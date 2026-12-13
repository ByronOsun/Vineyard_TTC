/**
 * Vineyard TTC CMS — database schema (Drizzle ORM, PostgreSQL).
 *
 * Conventions
 * - Primary keys are UUIDs (gen_random_uuid()), except append-only logs (bigint identity).
 * - Every editable content row holds its LIVE (published) values in ordinary columns. Unpublished edits are
 *   stored as a `content_revisions` row and referenced by `draft_revision_id`; publishing copies that draft
 *   onto the row. Preview reads the draft; the public site reads only rows with status 'published'.
 * - Timestamps are `timestamptz`. `updated_by` references the administrator who made the last change.
 * - Images are referenced through `media_assets` (never stored in the database); `media_usages` records
 *   where each image is used, so an image in use cannot be deleted.
 *
 * Documented in docs/cms-database-schema.md. Migrations: drizzle/ (generated, committed, applied explicitly).
 */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

// ---------------------------------------------------------------------------------------------- enums

/** One role (owner decision 2026-12-11): every administrator has full access. */
export const adminRole = pgEnum("admin_role", ["admin"]);
/** Article workflow uses all four; other content uses draft/published (archived = hidden but kept). */
export const contentStatus = pgEnum("content_status", ["draft", "pending", "published", "archived"]);
/**
 * Where a media file is stored. `blob` (Vercel Blob) is retired and unused: it was replaced by `supabase` before any
 * production use, and is kept only so that the migration adding `supabase` is purely additive.
 */
export const mediaStorage = pgEnum("media_storage", ["static", "local", "blob", "supabase"]);
export const inboxStatus = pgEnum("inbox_status", ["unread", "read", "archived"]);
/** Email delivery, kept separate from storage: an enquiry can be stored while its email failed. */
export const deliveryStatus = pgEnum("delivery_status", ["pending", "sent", "failed", "not_configured"]);
export const navMenu = pgEnum("nav_menu", ["main", "footer", "landing"]);
export const socialNetwork = pgEnum("social_network", ["facebook", "x", "youtube", "linkedin", "instagram"]);
export const bookFormat = pgEnum("book_format", ["hardcopy", "ebook"]);
export const revisionState = pgEnum("revision_state", ["draft", "published", "superseded"]);

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

/** Columns shared by every publishable content row. */
const publishable = {
  status: contentStatus("status").notNull().default("draft"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  /** Unpublished edits of a published row (see the file comment). */
  draftRevisionId: uuid("draft_revision_id").references((): AnyPgColumn => contentRevisions.id, { onDelete: "set null" }),
  updatedBy: uuid("updated_by").references((): AnyPgColumn => adminUsers.id, { onDelete: "set null" }),
  ...timestamps,
};

// ---------------------------------------------------------------------------------------------- access

export const adminUsers = pgTable(
  "admin_users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Stored lower-case (constraint below). */
    email: text("email").notNull(),
    name: text("name").notNull(),
    /**
     * scrypt hash of the password used before PIN sign-in. Kept (a rollback still works; it also proves identity when
     * a signed-in administrator sets their first PIN), but no longer accepted at sign-in. "none" for newer accounts.
     */
    passwordHash: text("password_hash").notNull(),
    /** scrypt hash of the sign-in PIN, in PHC-like format; never logged or returned to the browser. Null: none set yet. */
    pinHash: text("pin_hash"),
    role: adminRole("role").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    failedLoginCount: integer("failed_login_count").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    /** When the sign-in credential (PIN) last changed; older sessions are invalid. */
    passwordChangedAt: timestamp("password_changed_at", { withTimezone: true }).notNull().defaultNow(),
    /** Set when another administrator issues a temporary PIN; the account must change it before working. */
    mustChangePassword: boolean("must_change_password").notNull().default(false),
    ...timestamps,
  },
  (t) => [uniqueIndex("admin_users_email_key").on(t.email), check("admin_users_email_lower", sql`${t.email} = lower(${t.email})`)],
);

export const adminSessions = pgTable(
  "admin_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    /** SHA-256 of the session token; the token itself exists only in the visitor's cookie. */
    tokenHash: text("token_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    /** Absolute expiry; idle expiry is computed from last_seen_at. */
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipHash: text("ip_hash"),
    userAgent: text("user_agent"),
  },
  (t) => [uniqueIndex("admin_sessions_token_hash_key").on(t.tokenHash), index("admin_sessions_user_idx").on(t.userId), index("admin_sessions_expires_idx").on(t.expiresAt)],
);

export const loginAttempts = pgTable(
  "login_attempts",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    email: text("email").notNull(),
    ipHash: text("ip_hash").notNull(),
    succeeded: boolean("succeeded").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("login_attempts_email_idx").on(t.email, t.createdAt), index("login_attempts_ip_idx").on(t.ipHash, t.createdAt)],
);

// ---------------------------------------------------------------------------------------------- media

export const mediaAssets = pgTable(
  "media_assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** static: shipped in public/ (the 29 original images); local: development uploads; blob: Vercel Blob. */
    storage: mediaStorage("storage").notNull(),
    /** Path under public/ (static), path under the local media directory, or the object path in the Supabase bucket. */
    storageKey: text("storage_key").notNull(),
    /** URL used by the site (e.g. /images/team/dr-saida-salim.jpeg, or the Supabase Storage public URL). */
    url: text("url").notNull(),
    filename: text("filename").notNull(),
    mimeType: text("mime_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    width: integer("width"),
    height: integer("height"),
    alt: text("alt").notNull().default(""),
    folder: text("folder").notNull().default(""),
    sha256: text("sha256").notNull(),
    /** Key in lib/image-data.json for migrated images (e.g. "heroSlide1"); keeps the path ↔ record mapping. */
    legacyKey: text("legacy_key"),
    uploadedBy: uuid("uploaded_by").references(() => adminUsers.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("media_assets_storage_key").on(t.storage, t.storageKey),
    uniqueIndex("media_assets_legacy_key").on(t.legacyKey),
    index("media_assets_folder_idx").on(t.folder),
    check("media_assets_size_positive", sql`${t.byteSize} > 0`),
  ],
);

/** Where each image is used: entity + field. Prevents deleting images that content still references. */
export const mediaUsages = pgTable(
  "media_usages",
  {
    mediaId: uuid("media_id")
      .notNull()
      .references(() => mediaAssets.id, { onDelete: "restrict" }),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    field: text("field").notNull(),
  },
  (t) => [primaryKey({ columns: [t.mediaId, t.entityType, t.entityId, t.field] }), index("media_usages_entity_idx").on(t.entityType, t.entityId)],
);

// ---------------------------------------------------------------------------------------------- pages & SEO

export const pages = pgTable(
  "pages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Stable key used by the code ("home", "about", …). */
    key: text("key").notNull(),
    /** Public route; never changed by the CMS (established URLs must keep working). */
    path: text("path").notNull(),
    title: text("title").notNull(),
    ...publishable,
  },
  (t) => [uniqueIndex("pages_key").on(t.key), uniqueIndex("pages_path").on(t.path)],
);

/**
 * A section of a page. `type` names a schema in lib/cms/sections.ts that validates `data`
 * (headings, text, image ids, item lists). Sections are the existing ones only; the CMS never adds new types.
 */
export const pageSections = pgTable(
  "page_sections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pageId: uuid("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    type: text("type").notNull(),
    position: integer("position").notNull(),
    visible: boolean("visible").notNull().default(true),
    data: jsonb("data").notNull(),
    ...publishable,
  },
  (t) => [uniqueIndex("page_sections_page_key").on(t.pageId, t.key), index("page_sections_page_pos").on(t.pageId, t.position)],
);

/** SEO for pages, articles and books (one row per entity). */
export const seoMetadata = pgTable(
  "seo_metadata",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    title: text("title"),
    description: text("description"),
    /** Null = the entity's own URL (the default; avoids duplicate canonicals). */
    canonicalUrl: text("canonical_url"),
    ogTitle: text("og_title"),
    ogDescription: text("og_description"),
    ogImageId: uuid("og_image_id").references(() => mediaAssets.id, { onDelete: "set null" }),
    robotsIndex: boolean("robots_index").notNull().default(true),
    robotsFollow: boolean("robots_follow").notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex("seo_metadata_entity").on(t.entityType, t.entityId)],
);

// ---------------------------------------------------------------------------------------------- home

export const homepageSlides = pgTable("homepage_slides", {
  id: uuid("id").primaryKey().defaultRandom(),
  position: integer("position").notNull(),
  imageId: uuid("image_id")
    .notNull()
    .references(() => mediaAssets.id, { onDelete: "restrict" }),
  kicker: text("kicker").notNull(),
  heading: text("heading").notNull(),
  headingBold: boolean("heading_bold").notNull().default(false),
  /** CSS gradient over the photo (original slider overlay). */
  overlay: text("overlay").notNull().default(""),
  /** CSS object-position keeping the subject in view. */
  focus: text("focus").notNull().default("50% 50%"),
  /** Original slider buttons ({label, href}[]). Not shown on the poster, kept for the content record. */
  buttons: jsonb("buttons").notNull().default([]),
  enabled: boolean("enabled").notNull().default(true),
  ...publishable,
});

export const counters = pgTable("counters", {
  id: uuid("id").primaryKey().defaultRandom(),
  position: integer("position").notNull(),
  iconId: uuid("icon_id").references(() => mediaAssets.id, { onDelete: "restrict" }),
  value: integer("value").notNull(),
  label: text("label").notNull(),
  visible: boolean("visible").notNull().default(true),
  ...publishable,
});

// ---------------------------------------------------------------------------------------------- services & team

/** The four services of the Services page "What we offer" grid. */
export const services = pgTable(
  "services",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull(),
    position: integer("position").notNull(),
    /** Font Awesome icon key (as on the original). */
    icon: text("icon").notNull(),
    title: text("title").notNull(),
    /** Rich inline text (strings, {b}, {br}) as rendered today. */
    summary: jsonb("summary").notNull(),
    /** Optional longer description (rich text document). */
    details: jsonb("details"),
    imageId: uuid("image_id").references(() => mediaAssets.id, { onDelete: "restrict" }),
    buttonLabel: text("button_label"),
    buttonHref: text("button_href"),
    ...publishable,
  },
  (t) => [uniqueIndex("services_slug").on(t.slug)],
);

export const teamMembers = pgTable("team_members", {
  id: uuid("id").primaryKey().defaultRandom(),
  position: integer("position").notNull(),
  name: text("name").notNull(),
  role: text("role").notNull(),
  photoId: uuid("photo_id").references(() => mediaAssets.id, { onDelete: "restrict" }),
  bioParagraphs: jsonb("bio_paragraphs").notNull().default([]),
  bioList: jsonb("bio_list").notNull().default([]),
  visible: boolean("visible").notNull().default(true),
  ...publishable,
});

export const teamMemberLinks = pgTable(
  "team_member_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    memberId: uuid("member_id")
      .notNull()
      .references(() => teamMembers.id, { onDelete: "cascade" }),
    network: socialNetwork("network").notNull(),
    url: text("url").notNull(),
    enabled: boolean("enabled").notNull().default(true),
  },
  (t) => [uniqueIndex("team_member_links_member_network").on(t.memberId, t.network), check("team_member_links_https", sql`${t.url} like 'https://%'`)],
);

// ---------------------------------------------------------------------------------------------- insights

export const articleCategories = pgTable(
  "article_categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex("article_categories_slug").on(t.slug)],
);

export const articles = pgTable(
  "articles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    categoryId: uuid("category_id").references(() => articleCategories.id, { onDelete: "set null" }),
    author: text("author"),
    /** Teaser on the listing (plain text / inline HTML of the original intro). */
    excerpt: text("excerpt").notNull().default(""),
    /** Rich text document (Tiptap/ProseMirror JSON). */
    body: jsonb("body").notNull(),
    imageId: uuid("image_id").references(() => mediaAssets.id, { onDelete: "restrict" }),
    imageCaption: text("image_caption"),
    /** Scheduled publication: published but not public before this time. */
    publishAt: timestamp("publish_at", { withTimezone: true }),
    hits: integer("hits").notNull().default(0),
    /** Display-only (no rating system). */
    ratingCount: integer("rating_count").notNull().default(0),
    ...publishable,
  },
  (t) => [uniqueIndex("articles_slug").on(t.slug), index("articles_status_published").on(t.status, t.publishedAt)],
);

// ---------------------------------------------------------------------------------------------- publications

export const books = pgTable(
  "books",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull(),
    position: integer("position").notNull(),
    title: text("title").notNull(),
    shortTitle: text("short_title").notNull(),
    author: text("author"),
    coverId: uuid("cover_id").references(() => mediaAssets.id, { onDelete: "restrict" }),
    coverAlt: text("cover_alt").notNull(),
    tagline: text("tagline").notNull(),
    quote: jsonb("quote").notNull(),
    overview: jsonb("overview").notNull(),
    excerpt: jsonb("excerpt").notNull().default([]),
    /** { hardcopy: { available, price }, ebook: { available, price } }, price in KES or null. */
    formats: jsonb("formats").notNull(),
    /** The book's Amazon product page. When set, "Order your copy" and "Checkout" open it (new tab); when empty,
     * they keep the site's own order form. HTTPS only. */
    amazonUrl: text("amazon_url"),
    ...publishable,
  },
  (t) => [uniqueIndex("books_slug").on(t.slug), check("books_amazon_url_https", sql`${t.amazonUrl} is null or ${t.amazonUrl} like 'https://%'`)],
);

// ---------------------------------------------------------------------------------------------- navigation & settings

export const navigationItems = pgTable(
  "navigation_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    menu: navMenu("menu").notNull(),
    parentId: uuid("parent_id").references((): AnyPgColumn => navigationItems.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    label: text("label").notNull(),
    href: text("href").notNull(),
    external: boolean("external").notNull().default(false),
    enabled: boolean("enabled").notNull().default(true),
    ...publishable,
  },
  (t) => [index("navigation_items_menu_idx").on(t.menu, t.parentId, t.position)],
);

/** Key/value settings (organisation, contact, social, footer). Infrastructure secrets never live here. */
export const siteSettings = pgTable("site_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  draftRevisionId: uuid("draft_revision_id").references((): AnyPgColumn => contentRevisions.id, { onDelete: "set null" }),
  updatedBy: uuid("updated_by").references(() => adminUsers.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---------------------------------------------------------------------------------------------- inbox

export const contactEnquiries = pgTable(
  "contact_enquiries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    subject: text("subject").notNull(),
    message: text("message").notNull(),
    consent: boolean("consent").notNull(),
    /** The form's one-time key: a repeated submission (double click, retry) is stored once. */
    submissionKey: uuid("submission_key"),
    status: inboxStatus("status").notNull().default("unread"),
    emailStatus: deliveryStatus("email_status").notNull().default("pending"),
    emailError: text("email_error"),
    emailMessageId: text("email_message_id"),
    /** SHA-256 of the sender IP with a server secret; for abuse handling, not tracking. */
    ipHash: text("ip_hash"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
  },
  (t) => [index("contact_enquiries_status_created").on(t.status, t.createdAt), uniqueIndex("contact_enquiries_submission_key").on(t.submissionKey)],
);

export const bookOrders = pgTable(
  "book_orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookId: uuid("book_id").references(() => books.id, { onDelete: "set null" }),
    /** Snapshot of the title at order time. */
    bookTitle: text("book_title").notNull(),
    format: bookFormat("format").notNull(),
    quantity: integer("quantity").notNull(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone").notNull(),
    address: text("address").notNull().default(""),
    notes: text("notes").notNull().default(""),
    /** The form's one-time key: a repeated submission (double click, retry) is stored once. */
    submissionKey: uuid("submission_key"),
    status: inboxStatus("status").notNull().default("unread"),
    emailStatus: deliveryStatus("email_status").notNull().default("pending"),
    emailError: text("email_error"),
    emailMessageId: text("email_message_id"),
    ipHash: text("ip_hash"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp("read_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
  },
  (t) => [index("book_orders_status_created").on(t.status, t.createdAt), uniqueIndex("book_orders_submission_key").on(t.submissionKey), check("book_orders_quantity", sql`${t.quantity} between 1 and 50`)],
);

// ---------------------------------------------------------------------------------------------- history

/** Content versions: every saved draft, every publish, every restore. */
export const contentRevisions = pgTable(
  "content_revisions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    version: integer("version").notNull(),
    state: revisionState("state").notNull(),
    /** Full snapshot of the editable fields. */
    data: jsonb("data").notNull(),
    note: text("note"),
    createdBy: uuid("created_by").references(() => adminUsers.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("content_revisions_entity_version").on(t.entityType, t.entityId, t.version), index("content_revisions_entity_idx").on(t.entityType, t.entityId, t.createdAt)],
);

/** Audit trail. Never contains passwords, tokens or keys. */
export const activityLogs = pgTable(
  "activity_logs",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    actorId: uuid("actor_id").references(() => adminUsers.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    summary: text("summary").notNull(),
    ipHash: text("ip_hash"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("activity_logs_created_idx").on(t.createdAt), index("activity_logs_entity_idx").on(t.entityType, t.entityId)],
);
