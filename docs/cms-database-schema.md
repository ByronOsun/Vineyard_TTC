# CMS database schema

PostgreSQL (Neon in production, Docker locally), defined in [`lib/db/schema.ts`](../lib/db/schema.ts) with Drizzle ORM.
SQL migrations are generated into [`drizzle/`](../drizzle) and committed. They are applied only by
`npm run db:migrate` (never by a build or deployment); see [cms-deployment.md](cms-deployment.md).

## Conventions

- **Keys:** UUID primary keys (`gen_random_uuid()`); append-only logs use bigint identity columns.
- **Timestamps:** `timestamptz` (`created_at`, `updated_at`, `published_at`).
- **Publishing:** every editable content row carries `status` (`draft`, `pending`, `published`, `archived`),
  `published_at`, `updated_by` and `draft_revision_id`. The row's ordinary columns hold the **live** content.
  Unpublished edits of a live row are a `content_revisions` row referenced by `draft_revision_id`; publishing copies
  the draft onto the row. The public site reads only `status = 'published'`. Preview reads the draft.
- **Images:** never stored in the database. `media_assets` describes each file and where it is stored;
  `media_usages` records every place an image is used, and its foreign key (`ON DELETE RESTRICT`) makes it impossible
  to delete an image that content still uses.
- **Validation:** JSON columns (`page_sections.data`, `site_settings.value`, book `quote`/`overview`/`formats`,
  article `body`) are validated by the schemas in [`lib/cms/schemas.ts`](../lib/cms/schemas.ts) before every write.
  Required text can never be saved empty.
- **Secrets:** no table holds infrastructure credentials (Resend, Supabase Storage, database). PINs (and earlier passwords) are stored only as
  scrypt hashes; session tokens only as SHA-256 hashes.

## Enumerations

| Enum | Values |
|---|---|
| `admin_role` | `admin` (one role, full access; owner decision 2026-12-11) |
| `content_status` | `draft`, `pending`, `published`, `archived`. `pending` (awaiting approval) is unused since the single-role decision removed the approval step; it is kept rather than recreating the type in a migration |
| `media_storage` | `static` (shipped in `public/`), `local` (development uploads), `supabase` (Supabase Storage, production), `blob` (retired Vercel Blob: unused, kept so that adding `supabase` was purely additive) |
| `inbox_status` | `unread`, `read`, `archived` |
| `delivery_status` | `pending`, `sent`, `failed`, `not_configured` |
| `nav_menu` | `main` (header bar and dropdowns), `footer` (Quick Links), `landing` (home-screen menu) |
| `social_network` | `facebook`, `x`, `youtube`, `linkedin`, `instagram` |
| `book_format` | `hardcopy`, `ebook` |
| `revision_state` | `draft`, `published`, `superseded` |

## Tables

### Access

| Table | Purpose | Key constraints |
|---|---|---|
| `admin_users` | Administrators: email, name, role, active flag, `pin_hash` (scrypt; null until a PIN is set), `password_hash` (from before PIN sign-in; `none` for newer accounts), `password_changed_at` and `must_change_password` (the PIN's last change, and temporary PINs); `failed_login_count` and `locked_until` are no longer used | unique `email`; `CHECK email = lower(email)` |
| `admin_sessions` | Server-side sessions: SHA-256 of the cookie token, idle (`last_seen_at`) and absolute (`expires_at`) expiry | unique `token_hash`; FK `user_id` → `admin_users` (cascade) |
| `login_attempts` | Every sign-in attempt (hashed IP, success; `email` is empty since PIN sign-in) for rate limiting and lock-out | indexes on (`email`, time) and (`ip_hash`, time) |

### Media

| Table | Purpose | Key constraints |
|---|---|---|
| `media_assets` | Images: storage driver and key, public URL, file name, MIME type, bytes, width, height, alt text, folder, SHA-256, `legacy_key` (the `lib/image-data.json` key of migrated images) | unique (`storage`, `storage_key`); unique `legacy_key`; `CHECK byte_size > 0` |
| `media_usages` | Where each image is used (`entity_type`, `entity_id`, `field`) | PK of all four columns; FK `media_id` → `media_assets` **ON DELETE RESTRICT** |

### Pages and SEO

| Table | Purpose | Key constraints |
|---|---|---|
| `pages` | The site's pages: stable `key` (`home`, `about`, …), public `path` (never changed by the CMS), title | unique `key`, unique `path` |
| `page_sections` | The existing sections of each page: `type` (a schema in `lib/cms/schemas.ts`), position, visibility, validated `data` | unique (`page_id`, `key`); FK `page_id` (cascade) |
| `seo_metadata` | SEO for pages, articles and books: title, description, canonical URL (null = own URL), Open Graph title/description/image, robots index/follow | unique (`entity_type`, `entity_id`) |

### Content collections

| Table | Purpose |
|---|---|
| `homepage_slides` | The home screen's rotating slides: image, kicker, heading, overlay, focus (object-position), enabled, order |
| `counters` | About-page counters: icon, value, label, visibility, order |
| `services` | The four services of the Services "What we offer" grid: icon, title, rich summary, optional details, image and button |
| `team_members` | About-page team (About only): name, role, photo, biography paragraphs and list, visibility, order |
| `team_member_links` | Each member's own social profiles, individually enabled; `CHECK url LIKE 'https://%'`; unique (`member_id`, `network`) |
| `article_categories` | Insights categories (`slug`, `name`) |
| `articles` | Insights articles: slug, title, category, author, excerpt, rich-text `body` (Tiptap JSON), image and caption, `publish_at` (scheduling), hits, display-only rating count |
| `books` | Publications: slug, order, title, short title, author (nullable until confirmed), cover image (nullable: typographic cover), quote, overview, excerpt, formats and prices, `amazon_url` (nullable: the product page the order buttons open) |
| `navigation_items` | All three menus; `parent_id` (self FK, cascade) makes dropdowns; `external` opens in a new tab |
| `site_settings` | Key/value settings: `organisation`, `contact`, `social`, `footer` |

### Inbox

| Table | Purpose |
|---|---|
| `contact_enquiries` | Contact-form messages. `status` (unread/read/archived) and `email_status` (pending/sent/failed/not_configured, with the provider error) are separate, so a stored enquiry never implies the email was delivered. `submission_key` (unique): the form's one-time key, so a repeated submission is stored once. `ip_hash`: keyed hash, never the IP |
| `book_orders` | Checkout orders: book (FK, set null) plus a title snapshot, format, quantity (`CHECK 1–50`), customer details, the same two statuses and the same unique `submission_key` |

### History

| Table | Purpose |
|---|---|
| `content_revisions` | Every version of every content record: full snapshot, state (draft/published/superseded), author, time, note. Unique (`entity_type`, `entity_id`, `version`). The import writes version 1 of every record |
| `activity_logs` | Audit trail: actor, action, entity, summary, hashed IP, time. Never contains passwords, tokens or keys |

## Migrations

| File | Content |
|---|---|
| [`drizzle/0000_initial_cms_schema.sql`](../drizzle/0000_initial_cms_schema.sql) | All 22 tables, 9 enums, indexes, checks and foreign keys |
| [`drizzle/0001_admin_must_change_password.sql`](../drizzle/0001_admin_must_change_password.sql) | `admin_users.must_change_password` (Stage 2) |
| [`drizzle/0002_single_admin_role.sql`](../drizzle/0002_single_admin_role.sql) | One role: existing accounts become `admin`, then `admin_role` is recreated with that single value |
| [`drizzle/0003_inbox_submission_keys.sql`](../drizzle/0003_inbox_submission_keys.sql) | Adds the nullable `submission_key` column and a unique index to `contact_enquiries` and `book_orders` (additive; no existing data changes) |
| [`drizzle/0004_media_storage_supabase.sql`](../drizzle/0004_media_storage_supabase.sql) | Adds the value `supabase` to `media_storage` (`ALTER TYPE … ADD VALUE`; additive, no data changes). Needed because each media record's `storage` decides where its file is removed from |
| [`drizzle/0005_book_amazon_url.sql`](../drizzle/0005_book_amazon_url.sql) | Adds the nullable `books.amazon_url` with a `CHECK` that it starts with `https://` (additive; existing rows stay empty) |
| [`drizzle/0006_admin_pin.sql`](../drizzle/0006_admin_pin.sql) | Adds the nullable `admin_users.pin_hash` (additive; existing accounts are unchanged and have no PIN) |

To change the schema: edit `lib/db/schema.ts`, run `npm run db:generate -- --name <change>`, review the SQL, commit it,
and apply it locally with `npm run db:migrate`. Production follows the procedure in [cms-deployment.md](cms-deployment.md).
