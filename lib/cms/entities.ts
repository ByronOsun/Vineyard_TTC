/**
 * Publishable content types. For each: the table, the fields an editor may change (validated by Zod before any
 * draft is saved), the images those fields reference (for media_usages), and the cache tags to refresh when it is
 * published. lib/cms/publishing.ts works generically over this registry.
 *
 * A "snapshot" is the editable fields of one row; drafts and versions store snapshots in content_revisions.
 */
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/lib/db/client";
import * as t from "@/lib/db/schema";
import { cmsTags } from "./tags";
import { bookFormats, bookOverview, bookQuote, editedRichDocument, href, parseSection, rich, serviceIcons, settingSchemas, type SectionType } from "./schemas";

z.config({ jitless: true });

const text = z.string().trim().min(1, "Required");
const optionalText = z.string().trim();
const mediaId = z.uuid();
const position = z.number().int().min(0);

export type EntityDef = {
  label: string;
  table: typeof t.pageSections | typeof t.homepageSlides | typeof t.counters | typeof t.services | typeof t.teamMembers | typeof t.articles | typeof t.books | typeof t.navigationItems | typeof t.pages | typeof t.siteSettings;
  /** Primary key column name ("id", or "key" for settings). */
  key: "id" | "key";
  /** Whether rows have status/published_at (settings are always live once published). */
  hasStatus: boolean;
  /** Validates a snapshot (may depend on the row, e.g. a section's type). */
  validate: (snapshot: unknown, row: Record<string, unknown>) => Record<string, unknown>;
  /** The snapshot of a row as stored (editable fields only). */
  snapshotOf: (row: Record<string, unknown>, db: Database) => Promise<Record<string, unknown>>;
  /** Images referenced by a snapshot: [field, mediaId]. */
  mediaRefs: (snapshot: Record<string, unknown>) => [string, string][];
  /** Cache tags to refresh when published or unpublished. */
  tags: (row: Record<string, unknown>, db: Database) => Promise<string[]>;
  /** Public page that shows this content (for preview links). */
  previewPath: (row: Record<string, unknown>, db: Database) => Promise<string>;
  /** Converts a snapshot to column values where types differ (e.g. ISO date strings to Date). */
  toColumns?: (snapshot: Record<string, unknown>) => Record<string, unknown>;
  /** Checks that need the database (e.g. a unique web address); throws an Error with a message for the editor. */
  check?: (db: Database, id: string, snapshot: Record<string, unknown>) => Promise<void>;
  /** Writes extra data that lives in other tables (team member links). */
  applyExtra?: (db: Database, id: string, snapshot: Record<string, unknown>) => Promise<void>;
  /** A short human name for lists. */
  name: (row: Record<string, unknown>) => string;
};

const pick = (row: Record<string, unknown>, fields: string[]) => Object.fromEntries(fields.map((f) => [f, row[f] ?? null]));
const idRefs = (snapshot: Record<string, unknown>, fields: string[]): [string, string][] =>
  fields.filter((f) => typeof snapshot[f] === "string").map((f) => [f, snapshot[f] as string]);

async function pageKeyOf(db: Database, pageId: unknown) {
  const [page] = await db.select({ key: t.pages.key, path: t.pages.path }).from(t.pages).where(eq(t.pages.id, String(pageId)));
  return page;
}

// ------------------------------------------------------------------------------------------- schemas

const slideFields = ["position", "imageId", "kicker", "heading", "headingBold", "overlay", "focus", "buttons", "enabled"];
const slideSchema = z.object({
  position,
  imageId: mediaId,
  kicker: text,
  heading: text,
  headingBold: z.boolean(),
  overlay: optionalText,
  focus: z.string().regex(/^\d{1,3}% \d{1,3}%$/, "Use two percentages, e.g. 50% 50%"),
  buttons: z.array(z.object({ label: text, href })),
  enabled: z.boolean(),
});

const counterFields = ["position", "iconId", "value", "label", "visible"];
const counterSchema = z.object({ position, iconId: mediaId, value: z.number().int().min(0).max(1_000_000), label: text, visible: z.boolean() });

const serviceFields = ["position", "icon", "title", "summary", "details", "imageId", "buttonLabel", "buttonHref"];
const serviceSchema = z.object({
  position,
  icon: z.enum(serviceIcons, "Choose one of the icons"),
  title: text,
  summary: rich,
  details: editedRichDocument.nullable(),
  imageId: mediaId.nullable(),
  buttonLabel: optionalText.nullable(),
  buttonHref: href.nullable(),
});

const memberFields = ["position", "name", "role", "photoId", "bioParagraphs", "bioList", "visible"];
const memberSchema = z.object({
  position,
  name: text,
  role: text,
  photoId: mediaId,
  bioParagraphs: z.array(text),
  bioList: z.array(text),
  visible: z.boolean(),
  links: z.array(z.object({ network: z.enum(["facebook", "x", "youtube", "linkedin", "instagram"]), url: z.string().regex(/^https:\/\/\S+$/, "Use an https:// address"), enabled: z.boolean() })),
});

const slug = z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lower-case letters, numbers and hyphens").max(120);

const articleFields = ["slug", "title", "categoryId", "author", "excerpt", "body", "imageId", "imageCaption", "publishAt"];
const articleSchema = z.object({
  slug,
  title: text,
  categoryId: z.uuid().nullable(),
  author: optionalText.nullable(),
  excerpt: optionalText,
  body: editedRichDocument,
  imageId: mediaId.nullable(),
  imageCaption: optionalText.nullable(),
  publishAt: z.iso.datetime({ offset: true }).nullable(),
});

const bookFields = ["position", "slug", "title", "shortTitle", "author", "coverId", "coverAlt", "tagline", "quote", "overview", "excerpt", "formats", "amazonUrl"];
const bookSchema = z.object({
  position,
  slug,
  title: text,
  shortTitle: text,
  author: optionalText.nullable(),
  coverId: mediaId.nullable(),
  coverAlt: text,
  tagline: text,
  quote: bookQuote,
  overview: bookOverview,
  excerpt: z.array(text),
  formats: bookFormats,
  /** The book's Amazon product page (opened by the order buttons); empty keeps the site's own order form. */
  amazonUrl: z
    .string()
    .trim()
    .max(2048)
    .regex(/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i, "Use a full https:// address")
    .nullable()
    .default(null),
});

/** The web address (slug) must not be used by another item of the same kind. */
const uniqueSlug =
  (table: typeof t.articles | typeof t.books, what: string) =>
  async (db: Database, id: string, s: Record<string, unknown>) => {
    const [other] = await db
      .select({ title: table.title })
      .from(table as typeof t.articles)
      .where(and(eq(table.slug, String(s.slug)), ne(table.id, id)));
    if (other) throw new Error(`slug: the address "${String(s.slug)}" is already used by the ${what} "${other.title}"`);
  };

const navFields = ["position", "label", "href", "external", "enabled"];
const navSchema = z.object({ position, label: text, href, external: z.boolean(), enabled: z.boolean() });

// ------------------------------------------------------------------------------------------- registry

export const entities = {
  page_sections: {
    label: "Page section",
    table: t.pageSections,
    key: "id",
    hasStatus: true,
    validate: (s, row) => {
      const v = z.object({ position, visible: z.boolean(), data: z.unknown() }).parse(s);
      return { ...v, data: parseSection(row.type as SectionType, v.data) };
    },
    snapshotOf: async (row) => pick(row, ["position", "visible", "data"]),
    mediaRefs: (s) => {
      const refs: [string, string][] = [];
      const walk = (v: unknown, p: string) => {
        if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${p}[${i}]`));
        else if (v && typeof v === "object")
          for (const [k, x] of Object.entries(v)) {
            const path = p ? `${p}.${k}` : k;
            if (k.endsWith("Id") && typeof x === "string") refs.push([path, x]);
            else if (k.endsWith("Ids") && Array.isArray(x)) x.forEach((id, i) => typeof id === "string" && refs.push([`${path}[${i}]`, id]));
            else walk(x, path);
          }
      };
      walk(s.data, "");
      return refs;
    },
    tags: async (row, db) => [cmsTags.page((await pageKeyOf(db, row.pageId))?.key ?? ""), cmsTags.search],
    previewPath: async (row, db) => (await pageKeyOf(db, row.pageId))?.path ?? "/",
    name: (row) => `${String(row.key)} (${String(row.type)})`,
  },
  homepage_slides: {
    label: "Home slide",
    table: t.homepageSlides,
    key: "id",
    hasStatus: true,
    validate: (s) => slideSchema.parse(s),
    snapshotOf: async (row) => pick(row, slideFields),
    mediaRefs: (s) => idRefs(s, ["imageId"]),
    tags: async () => [cmsTags.slides, cmsTags.search],
    previewPath: async () => "/",
    name: (row) => String(row.heading),
  },
  counters: {
    label: "Counter",
    table: t.counters,
    key: "id",
    hasStatus: true,
    validate: (s) => counterSchema.parse(s),
    snapshotOf: async (row) => pick(row, counterFields),
    mediaRefs: (s) => idRefs(s, ["iconId"]),
    tags: async () => [cmsTags.counters, cmsTags.search],
    previewPath: async () => "/about",
    name: (row) => `${String(row.value)} ${String(row.label)}`,
  },
  services: {
    label: "Service",
    table: t.services,
    key: "id",
    hasStatus: true,
    validate: (s) => serviceSchema.parse(s),
    snapshotOf: async (row) => pick(row, serviceFields),
    mediaRefs: (s) => idRefs(s, ["imageId"]),
    tags: async () => [cmsTags.services, cmsTags.search],
    previewPath: async () => "/services",
    name: (row) => String(row.title),
  },
  team_members: {
    label: "Team member",
    table: t.teamMembers,
    key: "id",
    hasStatus: true,
    validate: (s) => memberSchema.parse(s),
    snapshotOf: async (row, db) => ({
      ...pick(row, memberFields),
      links: (await db.select().from(t.teamMemberLinks).where(eq(t.teamMemberLinks.memberId, String(row.id)))).map((l) => ({ network: l.network, url: l.url, enabled: l.enabled })),
    }),
    mediaRefs: (s) => idRefs(s, ["photoId"]),
    tags: async () => [cmsTags.team, cmsTags.search],
    previewPath: async () => "/about#team",
    applyExtra: async (db, id, s) => {
      const links = (s.links ?? []) as { network: "facebook" | "x" | "youtube" | "linkedin" | "instagram"; url: string; enabled: boolean }[];
      await db.delete(t.teamMemberLinks).where(eq(t.teamMemberLinks.memberId, id));
      if (links.length) await db.insert(t.teamMemberLinks).values(links.map((l) => ({ memberId: id, ...l })));
    },
    name: (row) => String(row.name),
  },
  articles: {
    label: "Article",
    table: t.articles,
    key: "id",
    hasStatus: true,
    validate: (s) => articleSchema.parse(s),
    check: uniqueSlug(t.articles, "article"),
    snapshotOf: async (row) => {
      const s = pick(row, articleFields);
      return { ...s, publishAt: row.publishAt instanceof Date ? row.publishAt.toISOString() : null };
    },
    mediaRefs: (s) => idRefs(s, ["imageId"]),
    toColumns: (s) => ({ ...s, publishAt: typeof s.publishAt === "string" ? new Date(s.publishAt) : null }),
    tags: async () => [cmsTags.articles, cmsTags.seo, cmsTags.search],
    previewPath: async (row) => `/vineyard-insights/${String(row.slug)}`,
    name: (row) => String(row.title),
  },
  books: {
    label: "Book",
    table: t.books,
    key: "id",
    hasStatus: true,
    validate: (s) => bookSchema.parse(s),
    check: uniqueSlug(t.books, "book"),
    snapshotOf: async (row) => pick(row, bookFields),
    mediaRefs: (s) => idRefs(s, ["coverId"]),
    tags: async () => [cmsTags.books, cmsTags.seo, cmsTags.search],
    previewPath: async (row) => `/publications/${String(row.slug)}`,
    name: (row) => String(row.title),
  },
  navigation_items: {
    label: "Menu item",
    table: t.navigationItems,
    key: "id",
    hasStatus: true,
    validate: (s) => navSchema.parse(s),
    snapshotOf: async (row) => pick(row, navFields),
    mediaRefs: () => [],
    tags: async () => [cmsTags.navigation],
    previewPath: async (row) => (row.menu === "landing" ? "/" : "/about"),
    name: (row) => `${String(row.menu)}: ${String(row.label)}`,
  },
  pages: {
    label: "Page",
    table: t.pages,
    key: "id",
    hasStatus: true,
    validate: (s) => z.object({ title: text }).parse(s),
    snapshotOf: async (row) => pick(row, ["title"]),
    mediaRefs: () => [],
    tags: async (row) => [cmsTags.page(String(row.key)), cmsTags.seo, cmsTags.search],
    previewPath: async (row) => String(row.path),
    name: (row) => String(row.title),
  },
  site_settings: {
    label: "Setting",
    table: t.siteSettings,
    key: "key",
    hasStatus: false,
    validate: (s, row) => ({ value: settingSchemas[row.key as keyof typeof settingSchemas].parse((s as { value: unknown }).value) }),
    snapshotOf: async (row) => ({ value: row.value }),
    mediaRefs: () => [],
    tags: async () => [cmsTags.settings, cmsTags.search],
    previewPath: async () => "/contact",
    name: (row) => String(row.key),
  },
} satisfies Record<string, EntityDef>;

export type EntityType = keyof typeof entities;
export const entityTypes = Object.keys(entities) as EntityType[];
export const isEntityType = (v: unknown): v is EntityType => typeof v === "string" && v in entities;
