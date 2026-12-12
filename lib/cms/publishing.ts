/**
 * Drafts, publishing and version history (no Next.js APIs here; the Server Actions in lib/cms/publish-actions.ts
 * check the session and refresh the cache with the tags these functions return).
 *
 * - A row's ordinary columns are the LIVE content. Saving a draft stores a snapshot of the editable fields in
 *   content_revisions (state "draft") and points the row's draft_revision_id at it; the live site is untouched.
 * - Publishing copies the draft (or, if there is none, the current values) onto the row, marks that revision
 *   "published" and the previous published one "superseded", and records which images the content uses.
 * - Restoring an old version makes it the draft again (it is not published until someone publishes it).
 * - Every operation is one transaction and writes the activity log.
 */
import { and, desc, eq, inArray, isNotNull, max, or } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { ZodError } from "zod";
import type { Database } from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import { logActivity } from "./activity";
import { entities, entityTypes, type EntityDef, type EntityType } from "./entities";

export class PublishingError extends Error {}

type Actor = { id: string; name: string };
type Row = Record<string, unknown> & { draftRevisionId?: string | null; status?: string };

const defOf = (type: EntityType) => entities[type] as EntityDef;
const column = (def: EntityDef, name: string) => (def.table as unknown as Record<string, AnyPgColumn>)[name];

async function loadRow(db: Database, def: EntityDef, id: string): Promise<Row> {
  const [row] = await db
    .select()
    .from(def.table as typeof t.pages)
    .where(eq(column(def, def.key), id));
  if (!row) throw new PublishingError(`${def.label} not found.`);
  return row as Row;
}

function validationMessage(e: unknown): string {
  if (e instanceof ZodError) return e.issues.map((i) => `${i.path.join(".") || "value"}: ${i.message}`).join("; ");
  return e instanceof Error ? e.message : String(e);
}

/** The values an editor works on: the draft if there is one, otherwise the live values. */
export async function getWorkingCopy(db: Database, type: EntityType, id: string) {
  const def = defOf(type);
  const row = await loadRow(db, def, id);
  let snapshot = await def.snapshotOf(row, db);
  if (row.draftRevisionId) {
    const [rev] = await db.select().from(t.contentRevisions).where(eq(t.contentRevisions.id, row.draftRevisionId));
    if (rev) snapshot = rev.data as Record<string, unknown>;
  }
  return { row, snapshot, hasDraft: Boolean(row.draftRevisionId), status: (row.status as string | undefined) ?? "published" };
}

async function nextVersion(db: Database, type: EntityType, id: string) {
  const [{ v }] = await db
    .select({ v: max(t.contentRevisions.version) })
    .from(t.contentRevisions)
    .where(and(eq(t.contentRevisions.entityType, type), eq(t.contentRevisions.entityId, id)));
  return (v ?? 0) + 1;
}

/** Saves (or replaces) the draft. Invalid content is refused; the live site does not change. */
export async function saveDraft(db: Database, actor: Actor, type: EntityType, id: string, input: unknown, note?: string) {
  const def = defOf(type);
  return db.transaction(async (tx) => {
    const row = await loadRow(tx, def, id);
    let snapshot: Record<string, unknown>;
    try {
      snapshot = def.validate(input, row);
      await def.check?.(tx, id, snapshot);
    } catch (e) {
      throw new PublishingError(`Not saved: ${validationMessage(e)}`);
    }
    let revisionId = row.draftRevisionId ?? null;
    if (revisionId) {
      await tx
        .update(t.contentRevisions)
        .set({ data: snapshot, note: note ?? null, createdBy: actor.id, createdAt: new Date() })
        .where(eq(t.contentRevisions.id, revisionId));
    } else {
      const [rev] = await tx
        .insert(t.contentRevisions)
        .values({ entityType: type, entityId: id, version: await nextVersion(tx, type, id), state: "draft", data: snapshot, note: note ?? null, createdBy: actor.id })
        .returning({ id: t.contentRevisions.id });
      revisionId = rev.id;
      await tx
        .update(def.table as typeof t.pages)
        .set({ draftRevisionId: revisionId } as never)
        .where(eq(column(def, def.key), id));
    }
    await logActivity(tx, { actorId: actor.id, action: "content.save_draft", entityType: type, entityId: id, summary: `${actor.name} saved a draft of ${def.label.toLowerCase()} "${def.name(row)}"` });
    return { revisionId };
  });
}

/** Publishes the draft (or the current values). Returns the cache tags to refresh. */
export async function publish(db: Database, actor: Actor, type: EntityType, id: string) {
  const def = defOf(type);
  return db.transaction(async (tx) => {
    const row = await loadRow(tx, def, id);
    const draft = row.draftRevisionId
      ? (await tx.select().from(t.contentRevisions).where(eq(t.contentRevisions.id, row.draftRevisionId)))[0]
      : undefined;
    let snapshot: Record<string, unknown>;
    try {
      snapshot = def.validate(draft ? draft.data : await def.snapshotOf(row, tx), row);
      await def.check?.(tx, id, snapshot);
    } catch (e) {
      throw new PublishingError(`Not published: ${validationMessage(e)}`);
    }
    const now = new Date();
    const { links: _links, ...fields } = snapshot;
    void _links;
    const columns = def.toColumns ? def.toColumns(fields) : fields;
    await tx
      .update(def.table as typeof t.pages)
      .set({
        ...columns,
        draftRevisionId: null,
        updatedBy: actor.id,
        updatedAt: now,
        ...(def.hasStatus ? { status: "published", publishedAt: (row.publishedAt as Date | null) ?? now } : {}),
      } as never)
      .where(eq(column(def, def.key), id));
    if (def.applyExtra) await def.applyExtra(tx, id, snapshot);

    // Version history: the previous published version is superseded; this one is the published version.
    await tx
      .update(t.contentRevisions)
      .set({ state: "superseded" })
      .where(and(eq(t.contentRevisions.entityType, type), eq(t.contentRevisions.entityId, id), eq(t.contentRevisions.state, "published")));
    if (draft) await tx.update(t.contentRevisions).set({ state: "published" }).where(eq(t.contentRevisions.id, draft.id));
    else
      await tx
        .insert(t.contentRevisions)
        .values({ entityType: type, entityId: id, version: await nextVersion(tx, type, id), state: "published", data: snapshot, createdBy: actor.id });

    // Images now used by this content (protects them from deletion in the media library).
    await tx.delete(t.mediaUsages).where(and(eq(t.mediaUsages.entityType, type), eq(t.mediaUsages.entityId, id)));
    const refs = def.mediaRefs(snapshot);
    if (refs.length) await tx.insert(t.mediaUsages).values(refs.map(([field, mediaId]) => ({ mediaId, entityType: type, entityId: id, field }))).onConflictDoNothing();

    await logActivity(tx, { actorId: actor.id, action: "content.publish", entityType: type, entityId: id, summary: `${actor.name} published ${def.label.toLowerCase()} "${def.name({ ...row, ...snapshot })}"` });
    return { tags: await def.tags({ ...row, ...snapshot }, tx) };
  });
}

/** Takes content off the public site (it stays in the CMS). Articles may be archived instead. */
export async function unpublish(db: Database, actor: Actor, type: EntityType, id: string, options: { archive?: boolean } = {}) {
  const def = defOf(type);
  if (!def.hasStatus) throw new PublishingError(`${def.label}s are always live; edit them instead.`);
  return db.transaction(async (tx) => {
    const row = await loadRow(tx, def, id);
    if (type === "pages") throw new PublishingError("Pages cannot be unpublished: their addresses must keep working. Hide sections instead.");
    await tx
      .update(def.table as typeof t.pages)
      .set({ status: options.archive ? "archived" : "draft", updatedBy: actor.id, updatedAt: new Date() } as never)
      .where(eq(column(def, def.key), id));
    await logActivity(tx, {
      actorId: actor.id,
      action: options.archive ? "content.archive" : "content.unpublish",
      entityType: type,
      entityId: id,
      summary: `${actor.name} ${options.archive ? "archived" : "unpublished"} ${def.label.toLowerCase()} "${def.name(row)}"`,
    });
    return { tags: await def.tags(row, tx) };
  });
}

/** Throws the draft away; the live content stays as it is. */
export async function discardDraft(db: Database, actor: Actor, type: EntityType, id: string) {
  const def = defOf(type);
  return db.transaction(async (tx) => {
    const row = await loadRow(tx, def, id);
    if (!row.draftRevisionId) return;
    await tx
      .update(def.table as typeof t.pages)
      .set({ draftRevisionId: null } as never)
      .where(eq(column(def, def.key), id));
    await tx.delete(t.contentRevisions).where(and(eq(t.contentRevisions.id, row.draftRevisionId), eq(t.contentRevisions.state, "draft")));
    await logActivity(tx, { actorId: actor.id, action: "content.discard_draft", entityType: type, entityId: id, summary: `${actor.name} discarded the draft of ${def.label.toLowerCase()} "${def.name(row)}"` });
  });
}

/** Makes an earlier version the draft again (to preview, then publish). */
export async function restoreVersion(db: Database, actor: Actor, type: EntityType, id: string, version: number) {
  const [rev] = await db
    .select()
    .from(t.contentRevisions)
    .where(and(eq(t.contentRevisions.entityType, type), eq(t.contentRevisions.entityId, id), eq(t.contentRevisions.version, version)));
  if (!rev) throw new PublishingError(`Version ${version} not found.`);
  const result = await saveDraft(db, actor, type, id, rev.data, `Restored from version ${version}`);
  await logActivity(db, { actorId: actor.id, action: "content.restore", entityType: type, entityId: id, summary: `${actor.name} restored version ${version} as a draft` });
  return result;
}

export async function listRevisions(db: Database, type: EntityType, id: string) {
  return db
    .select({
      id: t.contentRevisions.id,
      version: t.contentRevisions.version,
      state: t.contentRevisions.state,
      note: t.contentRevisions.note,
      createdAt: t.contentRevisions.createdAt,
      author: t.adminUsers.name,
    })
    .from(t.contentRevisions)
    .leftJoin(t.adminUsers, eq(t.contentRevisions.createdBy, t.adminUsers.id))
    .where(and(eq(t.contentRevisions.entityType, type), eq(t.contentRevisions.entityId, id)))
    .orderBy(desc(t.contentRevisions.version));
}

export type UnpublishedItem = { type: EntityType; label: string; id: string; name: string; status: string; hasDraft: boolean; updatedAt: Date | null; previewPath: string };

/** Everything with unpublished changes: saved drafts of live content, and content that is not published yet. */
export async function listUnpublished(db: Database): Promise<UnpublishedItem[]> {
  const items: UnpublishedItem[] = [];
  for (const type of entityTypes) {
    const def = defOf(type);
    const draftCol = column(def, "draftRevisionId");
    const where = def.hasStatus ? or(isNotNull(draftCol), inArray(column(def, "status"), ["draft"])) : isNotNull(draftCol);
    const rows = (await db
      .select()
      .from(def.table as typeof t.pages)
      .where(where)) as Row[];
    const draftIds = rows.map((r) => r.draftRevisionId).filter((v): v is string => Boolean(v));
    const drafts = draftIds.length ? await db.select().from(t.contentRevisions).where(inArray(t.contentRevisions.id, draftIds)) : [];
    for (const row of rows) {
      // Show what is waiting to be published: the draft's name, and when the draft was saved.
      const draft = drafts.find((d) => d.id === row.draftRevisionId);
      const current = draft ? { ...row, ...(draft.data as Record<string, unknown>) } : row;
      items.push({
        type,
        label: def.label,
        id: String(row[def.key]),
        name: def.name(current),
        status: (row.status as string | undefined) ?? "published",
        hasDraft: Boolean(row.draftRevisionId),
        updatedAt: draft?.createdAt ?? (row.updatedAt as Date | undefined) ?? null,
        previewPath: await def.previewPath(current, db),
      });
    }
  }
  return items.sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0));
}
