"use server";

import { updateTag } from "next/cache";
import { and, eq, max } from "drizzle-orm";
import { z } from "zod";
import { authorise } from "@/lib/auth/authorise";
import type { FormState } from "@/lib/auth/form-state";
import { getDatabase } from "@/lib/db";
import * as t from "@/lib/db/schema";
import { logActivity } from "./activity";
import { entities, isEntityType, type EntityDef, type EntityType } from "./entities";
import { publish, PublishingError, saveDraft } from "./publishing";
import { forgetPublishedSlugs } from "./slugs";
import { cmsTags } from "./tags";

z.config({ jitless: true });

/**
 * Editor actions (Stage 5+): save a draft from an editor form, publish several items at once (a whole menu, a page's
 * sections), add and remove list items (slides, menu items), and SEO (applied directly). Every action checks the
 * session and permission on the server.
 */

const refresh = (tags: string[]) => {
  for (const tag of new Set(tags)) if (tag) updateTag(tag);
  forgetPublishedSlugs();
};

const failed = (e: unknown): FormState => {
  if (e instanceof PublishingError) return { status: "error", message: e.message };
  console.error("[cms] editor:", e instanceof Error ? e.message : e);
  return { status: "error", message: "Something went wrong. Nothing was changed." };
};

function parseJson(form: FormData): unknown {
  const raw = form.get("json");
  if (typeof raw !== "string" || raw.length > 500_000) throw new PublishingError("Invalid request.");
  try {
    return JSON.parse(raw);
  } catch {
    throw new PublishingError("Invalid request.");
  }
}

function target(form: FormData): { type: EntityType; id: string } {
  const type = form.get("type");
  const id = form.get("id");
  if (!isEntityType(type) || typeof id !== "string" || !id || id.length > 100) throw new PublishingError("Invalid request.");
  return { type, id };
}

/** Saves the editor's values as a draft (validated on the server; the live site does not change). */
export async function saveDraftAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("content.edit");
  if (!auth.ok) return auth.state;
  try {
    const { type, id } = target(form);
    await saveDraft(getDatabase(), auth.session.admin, type, id, parseJson(form));
    return { status: "success", message: "Draft saved. Preview it, then publish when ready." };
  } catch (e) {
    return failed(e);
  }
}

/** Publishes several items of one type (e.g. every changed item of a menu). */
export async function publishManyAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("content.publish");
  if (!auth.ok) return auth.state;
  try {
    const type = form.get("type");
    const ids = z.array(z.string().min(1).max(100)).max(200).parse(JSON.parse(String(form.get("ids") ?? "[]")));
    if (!isEntityType(type)) throw new PublishingError("Invalid request.");
    const tags: string[] = [];
    for (const id of ids) tags.push(...(await publish(getDatabase(), auth.session.admin, type, id)).tags);
    refresh(tags);
    return { status: "success", message: ids.length ? `Published ${ids.length} change${ids.length === 1 ? "" : "s"}. The website shows them now.` : "Nothing to publish." };
  } catch (e) {
    return e instanceof z.ZodError ? { status: "error", message: "Invalid request." } : failed(e);
  }
}

/** Types that editors may add to and remove from (lists). */
const listTypes = ["homepage_slides", "navigation_items"] as const;
type ListType = (typeof listTypes)[number];

/**
 * Adds an item as a copy of a template (validated), NOT published: it appears on the site only after publishing.
 * Menu items: `menu` and optional `parentId` say where.
 */
export async function createItemAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("content.edit");
  if (!auth.ok) return auth.state;
  try {
    const type = form.get("type") as ListType;
    if (!listTypes.includes(type)) throw new PublishingError("Invalid request.");
    const def = entities[type] as EntityDef;
    const input = parseJson(form) as Record<string, unknown>;
    const db = getDatabase();
    if (type === "navigation_items") {
      const menu = z.enum(["main", "footer", "landing"]).parse(form.get("menu"));
      const parentId = form.get("parentId") ? z.uuid().parse(form.get("parentId")) : null;
      const [{ last }] = await db
        .select({ last: max(t.navigationItems.position) })
        .from(t.navigationItems)
        .where(and(eq(t.navigationItems.menu, menu), parentId ? eq(t.navigationItems.parentId, parentId) : undefined));
      const values = def.validate({ ...input, position: (last ?? -1) + 1 }, {}) as { label: string; href: string; external: boolean; enabled: boolean; position: number };
      const [row] = await db.insert(t.navigationItems).values({ ...values, menu, parentId, status: "draft", updatedBy: auth.session.admin.id }).returning();
      await logActivity(db, { actorId: auth.session.admin.id, action: "content.create", entityType: type, entityId: row.id, summary: `${auth.session.admin.name} added menu item "${row.label}" (not published yet)` });
    } else {
      const [{ last }] = await db.select({ last: max(t.homepageSlides.position) }).from(t.homepageSlides);
      const values = def.validate({ ...input, position: (last ?? -1) + 1 }, {}) as typeof t.homepageSlides.$inferInsert;
      const [row] = await db.insert(t.homepageSlides).values({ ...values, status: "draft", updatedBy: auth.session.admin.id }).returning();
      await logActivity(db, { actorId: auth.session.admin.id, action: "content.create", entityType: type, entityId: row.id, summary: `${auth.session.admin.name} added a home slide (not published yet)` });
    }
    return { status: "success", message: "Added (not published yet). Edit it, preview, then publish." };
  } catch (e) {
    if (e instanceof z.ZodError) return { status: "error", message: `Not added: ${e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}` };
    return failed(e);
  }
}

/** Removes a list item (and a menu item's sub-items). The last published home slide cannot be removed. */
export async function deleteItemAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("content.delete");
  if (!auth.ok) return auth.state;
  try {
    const { type, id } = target(form);
    if (!listTypes.includes(type as ListType)) throw new PublishingError("This content cannot be deleted here.");
    const db = getDatabase();
    const def = entities[type] as EntityDef;
    // The id column of THIS type's table (slides or menu items).
    const table = (type === "homepage_slides" ? t.homepageSlides : t.navigationItems) as typeof t.homepageSlides;
    const [row] = await db.select().from(table).where(eq(table.id, id));
    if (!row) throw new PublishingError("Not found.");
    if (type === "homepage_slides" && row.status === "published") {
      const published = await db.select({ id: t.homepageSlides.id }).from(t.homepageSlides).where(and(eq(t.homepageSlides.status, "published"), eq(t.homepageSlides.enabled, true)));
      if (published.length <= 1) throw new PublishingError("The home screen needs at least one published slide.");
    }
    const tags = await def.tags(row, db);
    await db.transaction(async (tx) => {
      await tx.delete(t.mediaUsages).where(and(eq(t.mediaUsages.entityType, type), eq(t.mediaUsages.entityId, id)));
      await tx.delete(table).where(eq(table.id, id));
      await logActivity(tx, { actorId: auth.session.admin.id, action: "content.delete", entityType: type, entityId: id, summary: `${auth.session.admin.name} deleted ${def.label.toLowerCase()} "${def.name(row)}"` });
    });
    if (row.status === "published") refresh(tags);
    return { status: "success", message: "Deleted." };
  } catch (e) {
    return failed(e);
  }
}

/** Moves an item up or down within its list by swapping positions, as drafts of both items (publish to apply). */
export async function moveItemAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("content.edit");
  if (!auth.ok) return auth.state;
  try {
    const { type, id } = target(form);
    const otherId = z.string().min(1).max(100).parse(form.get("otherId"));
    const db = getDatabase();
    const { getWorkingCopy } = await import("./publishing");
    const a = await getWorkingCopy(db, type, id);
    const b = await getWorkingCopy(db, type, otherId);
    await saveDraft(db, auth.session.admin, type, id, { ...a.snapshot, position: b.snapshot.position }, "Moved");
    await saveDraft(db, auth.session.admin, type, otherId, { ...b.snapshot, position: a.snapshot.position }, "Moved");
    return { status: "success", message: "Order changed (draft). Publish to apply it on the website." };
  } catch (e) {
    return failed(e);
  }
}

// ------------------------------------------------------------------------------------------ SEO

const seoInput = z.object({
  title: z.string().trim().min(1, "Required").max(120),
  description: z.string().trim().max(300).nullable(),
  canonicalUrl: z
    .string()
    .trim()
    .regex(/^https:\/\/\S+$/, "Use a full https:// address, or leave empty to use the page's own address")
    .nullable(),
  ogTitle: z.string().trim().max(120).nullable(),
  ogDescription: z.string().trim().max(300).nullable(),
  ogImageId: z.uuid().nullable(),
  robotsIndex: z.boolean(),
  robotsFollow: z.boolean(),
});

/**
 * SEO fields of a page, article or book. Applied directly (search metadata, not visible content); the previous
 * values are kept as a version and the change is logged.
 */
export async function saveSeoAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("seo.edit");
  if (!auth.ok) return auth.state;
  try {
    const kind = z.enum(["page", "article", "book"]).parse(form.get("kind"));
    const entityId = z.uuid().parse(form.get("entityId"));
    const raw = parseJson(form) as Record<string, unknown>;
    const blankToNull = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeof v === "string" && !v.trim() && k !== "title" ? null : v]));
    const values = seoInput.parse(blankToNull);
    const db = getDatabase();
    await db.transaction(async (tx) => {
      const [existing] = await tx.select().from(t.seoMetadata).where(and(eq(t.seoMetadata.entityType, kind), eq(t.seoMetadata.entityId, entityId)));
      let seoId: string;
      if (existing) {
        seoId = existing.id;
        await tx.update(t.seoMetadata).set({ ...values, updatedAt: new Date() }).where(eq(t.seoMetadata.id, existing.id));
      } else [{ id: seoId }] = await tx.insert(t.seoMetadata).values({ entityType: kind, entityId, ...values }).returning({ id: t.seoMetadata.id });
      // History is kept per SEO record (the same key the content import used for version 1).
      const [{ v }] = await tx
        .select({ v: max(t.contentRevisions.version) })
        .from(t.contentRevisions)
        .where(and(eq(t.contentRevisions.entityType, "seo_metadata"), eq(t.contentRevisions.entityId, seoId)));
      await tx
        .update(t.contentRevisions)
        .set({ state: "superseded" })
        .where(and(eq(t.contentRevisions.entityType, "seo_metadata"), eq(t.contentRevisions.entityId, seoId), eq(t.contentRevisions.state, "published")));
      await tx.insert(t.contentRevisions).values({ entityType: "seo_metadata", entityId: seoId, version: (v ?? 0) + 1, state: "published", data: values, createdBy: auth.session.admin.id });
      await logActivity(tx, { actorId: auth.session.admin.id, action: "seo.update", entityType: kind, entityId, summary: `${auth.session.admin.name} updated the SEO of "${values.title}"` });
    });
    refresh([cmsTags.seo]);
    return { status: "success", message: "SEO saved. Search engines see it the next time they visit." };
  } catch (e) {
    if (e instanceof z.ZodError) return { status: "error", message: e.issues.map((i) => `${String(i.path[0] ?? "value")}: ${i.message}`).join("; ") };
    return failed(e);
  }
}
