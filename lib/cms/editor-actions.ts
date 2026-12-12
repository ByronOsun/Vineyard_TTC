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
 * Editor actions (Stages 5–6): save a draft from an editor form, publish several items at once (a whole menu, a page's
 * sections), add and remove items (slides, menu items, services, team members, counters, articles, books), Insights
 * categories, and SEO (applied directly). Every action checks the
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

/** Types that editors may add to and remove from. */
const listTypes = ["homepage_slides", "navigation_items", "services", "team_members", "counters", "articles", "books"] as const;
type ListType = (typeof listTypes)[number];
const isListType = (v: unknown): v is ListType => listTypes.includes(v as ListType);

const tableOf = {
  homepage_slides: t.homepageSlides,
  navigation_items: t.navigationItems,
  services: t.services,
  team_members: t.teamMembers,
  counters: t.counters,
  articles: t.articles,
  books: t.books,
} as const;

/** A short random suffix for the temporary web address of a new item (renamed by the editor). */
const suffix = () => Math.random().toString(36).slice(2, 8);

async function nextPosition(db: ReturnType<typeof getDatabase>, table: typeof t.services) {
  const [{ last }] = await db.select({ last: max(table.position) }).from(table);
  return (last ?? -1) + 1;
}

/**
 * The starting values of a new item. Photos and icons start as a copy of the first item's (the editor changes
 * them); everything else starts blank. Validated like any edit.
 */
async function starter(db: ReturnType<typeof getDatabase>, type: Exclude<ListType, "navigation_items">, input: Record<string, unknown>): Promise<Record<string, unknown>> {
  switch (type) {
    case "homepage_slides":
      return { ...input, position: await nextPosition(db, t.homepageSlides as unknown as typeof t.services) };
    case "services": {
      return { position: await nextPosition(db, t.services), icon: "comment-medical", title: "New service", summary: ["Describe the service here."], details: null, imageId: null, buttonLabel: null, buttonHref: null };
    }
    case "team_members": {
      const [first] = await db.select().from(t.teamMembers).orderBy(t.teamMembers.position).limit(1);
      const [anyImage] = await db.select({ id: t.mediaAssets.id }).from(t.mediaAssets).limit(1);
      const photoId = first?.photoId ?? anyImage?.id;
      if (!photoId) throw new PublishingError("Add an image to the media library first.");
      return { position: await nextPosition(db, t.teamMembers as unknown as typeof t.services), name: "New team member", role: "Role", photoId, bioParagraphs: ["About this person."], bioList: [], visible: true, links: [] };
    }
    case "counters": {
      const [first] = await db.select().from(t.counters).orderBy(t.counters.position).limit(1);
      if (!first?.iconId) throw new PublishingError("Add an icon to the media library first.");
      return { position: await nextPosition(db, t.counters as unknown as typeof t.services), iconId: first.iconId, value: 0, label: "New counter", visible: true };
    }
    case "articles": {
      const [category] = await db.select().from(t.articleCategories).orderBy(t.articleCategories.name).limit(1);
      return {
        slug: `new-article-${suffix()}`,
        title: "New article",
        categoryId: category?.id ?? null,
        author: null,
        excerpt: "",
        body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Start writing here." }] }] },
        imageId: null,
        imageCaption: null,
        publishAt: null,
      };
    }
    case "books":
      return {
        position: await nextPosition(db, t.books as unknown as typeof t.services),
        slug: `new-book-${suffix()}`,
        title: "New book",
        shortTitle: "New book",
        author: null,
        coverId: null,
        coverAlt: "Cover of the new book",
        tagline: "A short line about the book.",
        quote: { lead: "A quote", body: "about the book", emphasis: "in a few words", by: "Name", role: "Role" },
        overview: { heading: "About the book", intro: ["Introduce the book here."], topicsLead: "It covers:", topics: ["A topic"], outro: [], closing: [] },
        excerpt: [],
        formats: { hardcopy: { available: false, price: null }, ebook: { available: false, price: null } },
      };
  }
}

/**
 * Adds an item, NOT published: it appears on the site only after publishing. Menu items: `menu` and optional
 * `parentId` say where, and the text and link come from the form; slides copy the given template; other types start
 * from `starter`. Returns the new item's id (for editors that open it).
 */
export async function createItemAction(_prev: FormState, form: FormData): Promise<FormState & { id?: string }> {
  const auth = await authorise("content.edit");
  if (!auth.ok) return auth.state;
  try {
    const type = form.get("type");
    if (!isListType(type)) throw new PublishingError("Invalid request.");
    const def = entities[type] as EntityDef;
    const db = getDatabase();
    let id: string;
    if (type === "navigation_items") {
      const input = parseJson(form) as Record<string, unknown>;
      const menu = z.enum(["main", "footer", "landing"]).parse(form.get("menu"));
      const parentId = form.get("parentId") ? z.uuid().parse(form.get("parentId")) : null;
      const [{ last }] = await db
        .select({ last: max(t.navigationItems.position) })
        .from(t.navigationItems)
        .where(and(eq(t.navigationItems.menu, menu), parentId ? eq(t.navigationItems.parentId, parentId) : undefined));
      const values = def.validate({ ...input, position: (last ?? -1) + 1 }, {}) as { label: string; href: string; external: boolean; enabled: boolean; position: number };
      [{ id }] = await db.insert(t.navigationItems).values({ ...values, menu, parentId, status: "draft", updatedBy: auth.session.admin.id }).returning({ id: t.navigationItems.id });
    } else {
      const input = type === "homepage_slides" ? (parseJson(form) as Record<string, unknown>) : {};
      const snapshot = def.validate(await starter(db, type, input), {});
      const { links: _links, ...fields } = snapshot;
      void _links;
      const table = tableOf[type] as typeof t.services;
      [{ id }] = await db
        .insert(table)
        .values({
          ...(def.toColumns ? def.toColumns(fields) : fields),
          // A service's internal key (not edited, not shown).
          ...(type === "services" ? { slug: `service-${suffix()}` } : {}),
          status: "draft",
          updatedBy: auth.session.admin.id,
        } as typeof t.services.$inferInsert)
        .returning({ id: table.id });
    }
    await logActivity(db, { actorId: auth.session.admin.id, action: "content.create", entityType: type, entityId: id, summary: `${auth.session.admin.name} added a ${def.label.toLowerCase()} (not published yet)` });
    return { status: "success", message: "Added (not published yet). Edit it, preview, then publish.", id };
  } catch (e) {
    if (e instanceof z.ZodError) return { status: "error", message: `Not added: ${e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}` };
    return failed(e);
  }
}

/**
 * Removes an item (a menu item with its sub-items; a team member with their profile links). Slides and menu items
 * can be removed at any time (the last published slide is protected); services, team members, counters, articles
 * and books only once they are not on the website, so nothing public disappears by accident.
 */
export async function deleteItemAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("content.delete");
  if (!auth.ok) return auth.state;
  try {
    const { type, id } = target(form);
    if (!isListType(type)) throw new PublishingError("This content cannot be deleted here.");
    const db = getDatabase();
    const def = entities[type] as EntityDef;
    // The id column of THIS type's table.
    const table = tableOf[type] as unknown as typeof t.homepageSlides;
    const [row] = await db.select().from(table).where(eq(table.id, id));
    if (!row) throw new PublishingError("Not found.");
    if (type === "homepage_slides" && row.status === "published") {
      const published = await db.select({ id: t.homepageSlides.id }).from(t.homepageSlides).where(and(eq(t.homepageSlides.status, "published"), eq(t.homepageSlides.enabled, true)));
      if (published.length <= 1) throw new PublishingError("The home screen needs at least one published slide.");
    }
    if (type !== "homepage_slides" && type !== "navigation_items" && row.status === "published")
      throw new PublishingError(`This ${def.label.toLowerCase()} is on the website. Unpublish it first, then delete it.`);
    const tags = await def.tags(row, db);
    await db.transaction(async (tx) => {
      await tx.delete(t.mediaUsages).where(and(eq(t.mediaUsages.entityType, type), eq(t.mediaUsages.entityId, id)));
      if (type === "articles" || type === "books") await tx.delete(t.seoMetadata).where(and(eq(t.seoMetadata.entityType, type === "articles" ? "article" : "book"), eq(t.seoMetadata.entityId, id)));
      await tx.delete(table).where(eq(table.id, id));
      await logActivity(tx, { actorId: auth.session.admin.id, action: "content.delete", entityType: type, entityId: id, summary: `${auth.session.admin.name} deleted ${def.label.toLowerCase()} "${def.name(row)}"` });
    });
    if (row.status === "published") refresh(tags);
    return { status: "success", message: "Deleted." };
  } catch (e) {
    return failed(e);
  }
}

// ------------------------------------------------------------------------------------------ article categories

const categoryName = z.string().trim().min(1, "Enter a name").max(60);
const slugify = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "category";

/**
 * Adds, renames or deletes an Insights category. Categories are labels, applied at once; deleting one leaves its
 * articles without a category.
 */
export async function categoryAction(_prev: FormState, form: FormData): Promise<FormState> {
  const auth = await authorise("content.edit");
  if (!auth.ok) return auth.state;
  try {
    const op = z.enum(["add", "rename", "delete"]).parse(form.get("op"));
    const db = getDatabase();
    const actor = auth.session.admin;
    if (op === "add") {
      const name = categoryName.parse(form.get("name"));
      const slug = slugify(name);
      const [clash] = await db.select().from(t.articleCategories).where(eq(t.articleCategories.slug, slug));
      if (clash) throw new PublishingError(`There is already a category "${clash.name}".`);
      const [row] = await db.insert(t.articleCategories).values({ slug, name }).returning();
      await logActivity(db, { actorId: actor.id, action: "category.create", entityType: "article_categories", entityId: row.id, summary: `${actor.name} added the Insights category "${name}"` });
    } else {
      const id = z.uuid().parse(form.get("id"));
      const [row] = await db.select().from(t.articleCategories).where(eq(t.articleCategories.id, id));
      if (!row) throw new PublishingError("Not found.");
      if (op === "rename") {
        const name = categoryName.parse(form.get("name"));
        await db.update(t.articleCategories).set({ name, updatedAt: new Date() }).where(eq(t.articleCategories.id, id));
        await logActivity(db, { actorId: actor.id, action: "category.update", entityType: "article_categories", entityId: id, summary: `${actor.name} renamed the Insights category "${row.name}" to "${name}"` });
      } else {
        await db.delete(t.articleCategories).where(eq(t.articleCategories.id, id));
        await logActivity(db, { actorId: actor.id, action: "category.delete", entityType: "article_categories", entityId: id, summary: `${actor.name} deleted the Insights category "${row.name}"` });
      }
    }
    refresh([cmsTags.articles, cmsTags.search]);
    return { status: "success", message: op === "add" ? "Category added." : op === "rename" ? "Category renamed. The website shows it now." : "Category deleted." };
  } catch (e) {
    if (e instanceof z.ZodError) return { status: "error", message: e.issues.map((i) => i.message).join("; ") };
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
