# CMS architecture

The Vineyard TTC content management system is part of the existing Next.js application (not a separate site).

```
PostgreSQL (Neon / local Docker)  →  lib/cms (typed content services)  →  existing public components
                                       ↑
                         /admin (dashboard, Server Actions; every action checks login and role)
```

- **Public design is unchanged.** Content services return the same data shapes the components use today, so the
  public pages keep their markup, styles and behaviour. Only where content comes from changes.
- **Published content only.** Public reads filter `status = 'published'`; drafts are visible only in the protected
  preview (Next.js Draft Mode).
- **No redeploy to publish.** Public reads are cached (`'use cache'` with cache tags); publishing invalidates the
  affected tags.
- **Failure handling.** If the database is unavailable, visitors get the cached page or the built-in content; the
  error is logged and never shown.

## Status by stage

All nine stages are complete **locally**. Nothing has been deployed; production steps and their checklist are in
[cms-deployment.md](cms-deployment.md).


| Stage | Scope | Status |
|---|---|---|
| 1. Foundation | Docker PostgreSQL, Drizzle schema and migrations, content import and report | Done |
| 2. Authentication and roles | Login, sessions, RBAC, bootstrap, admin shell, activity log ([cms-authentication.md](cms-authentication.md)) | Done |
| 3. Public website integration | Pages, search, sitemap and metadata read from the CMS ([cms-content-management.md](cms-content-management.md)) | Done |
| 4. Publishing and previews | Drafts, preview, publish/unpublish, versions, cache refresh (no approval step: one role) | Done |
| 5. Site-wide editors | Settings, contact, navigation, SEO, pages and sections, home slides | Done |
| 6. Content collections | Services, team and counters, Insights (rich text editor, categories, scheduling), publications | Done |
| 7. Media library | Uploads (local / Supabase Storage; Vercel Blob replaced before production), Sharp validation and cleaning, replacement, where-used and deletion protection | Done |
| 8. Inbox and dashboard | Contact messages and book orders saved before their emails, separate delivery status and resend, inbox, dashboard figures | Done |
| 9. Final testing and documentation | Security suite, HTTP and visual verification, all documentation, deployment checklist | Done |

## Code layout

| Path | Purpose |
|---|---|
| `lib/db/schema.ts` | Database schema ([cms-database-schema.md](cms-database-schema.md)) |
| `lib/db/client.ts` | Connection factory (no `server-only`, so CLI scripts can use it) |
| `lib/db/index.ts` | Server-only database entry point for application code |
| `lib/cms/schemas.ts` | Validation of sections, settings and structured columns |
| `lib/cms/migration/` | Content import and the article HTML → rich-text converter |
| `scripts/cms/` | `db-migrate.ts`, `import-content.ts`, Docker init SQL |
| `drizzle/` | Generated SQL migrations (committed) |
| `compose.yaml` | Local PostgreSQL 17 on port 5434 |
| `tests-db/` | Database integration tests (`npm run test:db`) |
| `lib/auth/` | Passwords, permissions, sessions and sign-in (`service.ts`), request layer (`dal.ts`), Server Actions (`actions.ts`) |
| `lib/admin/nav.ts` | Admin sidebar sections and their permissions |
| `lib/cms/activity.ts`, `lib/cms/dashboard.ts` | Activity log writer; dashboard figures and recent activity |
| `app/admin/` | Admin routes: `login`, and inside `(panel)` the signed-in shell with `dashboard`, `users`, `activity`, `account` |
| `components/admin/` | Admin interface components |
| `lib/cms/read.ts` | Reads published content from the database into the rendered shapes |
| `lib/cms/content.ts` | Public content access layer: cached, tagged readers with the built-in fallback |
| `lib/cms/fallback.ts` | Built-in content (same shapes, from `lib/content`) for outages and as the test reference |
| `lib/cms/types.ts`, `lib/cms/metadata.ts` | Rendered content shapes; page metadata from CMS SEO fields |
| `lib/cms/slugs.ts` | Published slugs for the proxy's 404 check |
| `components/cms/RichDocument.tsx` | Allowlist rich-text renderer |
| `lib/cms/entities.ts`, `lib/cms/tags.ts` | Publishable content types (fields, validation, images, cache tags); cache tag names |
| `lib/cms/publishing.ts`, `lib/cms/publish-actions.ts` | Drafts, publishing, versions; their Server Actions |
| `app/api/preview/` | Preview (Draft Mode) on and off |
| `lib/auth/authorise.ts` | Shared session-and-permission check for Server Actions |
| `lib/cms/editor-actions.ts`, `lib/cms/editor-data.ts` | Editor Server Actions (save draft, publish several, add/remove/reorder, SEO) and editor data loading |
| `lib/cms/rich-markup.ts`, `lib/admin/hints.ts` | Short rich text ↔ `**bold**` markup; editor field labels and help |
| `components/admin/editor/` | Generic form (`JsonForm`), image picker, entity editor, SEO form, rich text editor (`RichTextEditor`, Tiptap) |
| `lib/media/` | Upload checks and cleaning (`process.ts`, Sharp), storage selection and the local adapter (`storage.ts`), the server-only Supabase Storage adapter (`supabase.ts`) and its non-secret settings (`supabase-config.ts`, also used by `next.config.ts`), where-used (`references.ts`), Server Actions (`actions.ts`) |
| `app/media/[...path]/route.ts` | Serves locally stored uploads (development storage only) |
| `components/admin/MediaForms.tsx`, `components/admin/MediaGrid.tsx` | Upload, details, replace and delete forms; the library grid |
| `lib/json-ld.ts` | Safe serialisation of structured data (JSON-LD) into the page |
| `tests/`, `tests-db/` | Unit tests (no database) and database integration tests, including the security suites (`tests/security.test.tsx`, `tests-db/security.test.ts`) |
| `lib/inbox/` | Saving messages and orders and recording email delivery (`store.ts`), inbox queries, Server Actions (read / archive / delete / resend) |
| `components/admin/InboxList.tsx`, `components/admin/MessageActions.tsx`, `components/admin/InboxBits.tsx` | Inbox list with bulk actions, message controls, email status badge |
| `components/admin/CollectionList.tsx`, `components/admin/CategoryManager.tsx` | Lists of items edited in place (services, team, counters); Insights categories |

## Added packages

| Package | Type | Purpose |
|---|---|---|
| `drizzle-orm` | dependency | Typed database queries and the migration runner |
| `postgres` | dependency | PostgreSQL driver (works with local PostgreSQL and Neon) |
| `sharp` | dependency (moved from devDependencies) | Reads real image dimensions and formats; validates uploads |
| `drizzle-kit` | devDependency | Generates SQL migrations from the schema |
| `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extension-text-align`, `@tiptap/extension-image` (3.35.2) | dependency | The rich text editor for Insights articles (admin only; loaded only on the article editor). `npm audit --omit=dev`: 0 vulnerabilities |
| `@supabase/storage-js` (2.120.0) | dependency | Supabase's official Storage client (the storage part of `@supabase/supabase-js`, without the auth, realtime, database and functions clients this app does not use). Used only on the server when `MEDIA_STORAGE=supabase`. Replaced `@vercel/blob`, whose Zod override was removed with it. `npm audit --omit=dev`: 0 vulnerabilities |
| `tsx` | devDependency | Runs the TypeScript CLI scripts (import, migrations, bootstrap) with the project's `@/` paths. Not part of the deployed application |

All approved packages are now installed.

## Commands

| Command | What it does |
|---|---|
| `npm run db:up` / `npm run db:down` | Start / stop the local PostgreSQL container |
| `npm run db:generate -- --name <change>` | Generate a SQL migration after a schema change |
| `npm run db:migrate` | Apply migrations (local by default; remote databases need explicit confirmation) |
| `npm run cms:import` | Import the existing content into an empty database (never overwrites); writes [cms-content-migration.md](cms-content-migration.md). `-- --dry-run` compares and rolls back: the only safe way to re-check a live database, since a normal re-import can recreate deleted or renamed content ([cms-deployment.md](cms-deployment.md)) |
| `npm run test:db` | Database integration tests against the separate `vineyard_cms_test` database |
| `npm run cms:create-admin` | Create the first administrator (interactive; only while none exists) |
