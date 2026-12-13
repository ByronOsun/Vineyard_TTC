# CMS deployment

> **Status: not deployed.** Everything described here has been built and tested locally only. No production
> database, storage bucket, environment variable, DNS record, email setting or administrator account has been created or
> changed, and nothing has been pushed to GitHub. **Each production step below needs explicit approval from the owner
> first.** Do not treat the production CMS as operational until the verification at the end has been completed.

## Environments

| | Development (local) | Production (Vercel) |
|---|---|---|
| Application | `npm run dev`, or `npm run build && npm start` | Vercel project for `vineyard-ttc.vizia.co.ke` |
| Database | Docker PostgreSQL 17 (`compose.yaml`, port 5434) | Neon PostgreSQL (pooled connection, TLS) |
| Media uploads | `.media/` (gitignored) | Supabase Storage (a public bucket; storage only, the database stays Neon) |
| Email | Usually not configured (messages are still saved in the inbox) | Resend, sender on a verified domain |
| Configuration | `.env.local` (gitignored) | Vercel → Settings → Environment Variables |

All variables are documented in [`.env.example`](../.env.example). Never commit real values.

## Local setup

```bash
npm install
npm run db:up            # start PostgreSQL (Docker)
npm run db:migrate       # create the tables (local database only)
npm run cms:import       # import the existing site content (idempotent); writes docs/cms-content-migration.md
npm run cms:create-admin # first administrator, interactive (works only while none exists)
npm run dev              # http://localhost:3000, CMS at /admin
npm run test:db          # database integration tests (separate vineyard_cms_test database)
```

`.env.local` needs `DATABASE_URL` and `DATABASE_URL_TEST` (values in `.env.example`, matching `compose.yaml`).
`CMS_SECRET` is recommended locally too (otherwise a random value is used per process, which resets the IP hashes).

> **Warning: keep local development off the Neon production database.**
>
> - The Neon project's connection variables (`DATABASE_URL`, pooled, and `DATABASE_URL_UNPOOLED`, direct) are kept
>   in **`.env.neon`**. Next.js and the npm scripts never load that file; it is read only when you deliberately use
>   its values, as in the production steps below.
> - **`.env.local` must keep pointing at the local Docker database** (`127.0.0.1:5434`, as in `.env.example`).
>   Everything local reads it: `npm run dev`, `npm run build`, the CMS scripts and the tests.
> - **Do not run `neon env pull` or `neon init` in this repository** without first understanding their effects: both
>   write the Neon branch's connection details into `.env.local`, replacing the local `DATABASE_URL` with the
>   **production** database, so local runs would read and write live data. If it happens, put the local value back
>   in `.env.local` before running anything else.
> - **Never commit, share or paste `.env.neon`** (or its values) anywhere. Git ignores it (`.env*` in `.gitignore`);
>   keep it readable by your user only (`chmod 600 .env.neon`).

## Safety rules built into the tooling

- **Migrations never run during `next build` or a deployment.** `npm run build` is plain `next build`. Migrations
  are applied by a person, from their machine, before the deployment that needs them.
- `npm run db:migrate`, `npm run cms:import` and `npm run cms:create-admin` **refuse a remote database** unless
  run with `--production` **and** the matching confirmation variable set to the database name:
  `CMS_CONFIRM_PRODUCTION_MIGRATION`, `CMS_CONFIRM_PRODUCTION_IMPORT`, `CMS_CONFIRM_PRODUCTION_ADMIN`. Set these only
  in the shell for that one command, never in Vercel.
- The import never overwrites an existing record. A normal (writing) import is for the **initial setup of an empty
  database only**: it matches records by a natural key (position for slides and counters, name for team members, web
  address for articles and books), so after go-live a normal re-import would recreate, **as published**, any source
  item that an administrator has since deleted or renamed. To check a live database against the source, use
  `--dry-run` only: it runs the same comparison, then rolls everything back.
- There is no default administrator and no registration page; the first administrator is created interactively.

## Deployment checklist (for when it is approved)

Work through the steps in order. Tick each one only when its check passes.

### 1. Before starting

- [ ] Owner approval for each production step below (database, data import, Supabase Storage, environment variables, email,
      first administrator, deployment).
- [ ] Local verification passes on the commit to deploy: `npm run lint`, `npm run typecheck`, `npm test`,
      `npm run test:db`, `npm run build` (results in [cms-testing-report.md](cms-testing-report.md)).
- [ ] The commit is pushed to the GitHub repository Vercel deploys from (needs approval: nothing has been pushed).

### 2. Database (Neon)

- [ ] Create the database: Vercel → Storage → Neon (or neon.tech), in a region close to the Vercel functions. The
      examples below assume the database is named `neondb` (Neon's default); use the real name everywhere it appears.
- [ ] Note the two connection strings (Neon Console → **Connect**; the *Connection pooling* switch changes between them):
      - **direct** (host `ep-….neon.tech`, no `-pooler`): for the one-off commands in this step and in step 6.
        Neon recommends a direct connection for schema migrations, because its pooler runs PgBouncer in transaction
        mode, which does not support session settings or session advisory locks
        ([Neon: connection pooling](https://neon.com/docs/connect/connection-pooling));
      - **pooled** (host `ep-…-pooler….neon.tech`): for the application, in step 4.

      Both include `sslmode=require` (Neon may also add `channel_binding=require`, which the database driver supports).
      Never paste either string into a document, a commit, a chat or a command line that is saved in shell history.
- [ ] In a terminal on your machine, in the project folder, load the **direct** string into a shell variable without
      showing it (bash), and check it before using it:
      ```bash
      read -rs NEON_DIRECT_URL   # paste the direct connection string, then press Enter (nothing is shown)
      echo "${NEON_DIRECT_URL##*@}" | cut -d/ -f1   # shows only the host: it must be your Neon endpoint, without -pooler
      ```
      Every command below receives this value explicitly as `DATABASE_URL`. A value given in the command takes
      precedence over `.env.local`, which still points at the local database, so a command that omits it targets the
      **local** database instead. Check the target every time: the migration prints
      `Migrating REMOTE database "neondb" on ep-….neon.tech…` and the administrator command prints
      `Create the first administrator in "neondb" on ep-….neon.tech` before doing anything; the import names its target
      on the **Target** line of its report. Stop if any of them says `local` or `127.0.0.1`.
- [ ] Apply the migrations (`drizzle/0000` … `0006`):
      ```bash
      DATABASE_URL="$NEON_DIRECT_URL" CMS_CONFIRM_PRODUCTION_MIGRATION=neondb npm run db:migrate -- --production
      ```
- [ ] Import the site content, **once**, into the new, empty database:
      ```bash
      DATABASE_URL="$NEON_DIRECT_URL" CMS_CONFIRM_PRODUCTION_IMPORT=neondb npm run cms:import -- --production
      ```
      Check the result in the report it writes, `docs/cms-content-migration.md`: **Target:** REMOTE database `neondb`
      on `ep-….neon.tech`; **Total:** 140 imported, 140 verified, 0 mismatched; 29 images mapped; no errors. The
      terminal shows the same per table and ends with `images 29, usages +34, mismatches 0, errors 0` (as in the local
      run).

      Do not run a normal import against this database again: after go-live it could recreate deleted or renamed
      content as published (see "Safety rules" above). To re-check it later, add `--dry-run`, which changes nothing:
      ```bash
      DATABASE_URL="$NEON_DIRECT_URL" CMS_CONFIRM_PRODUCTION_IMPORT=neondb npm run cms:import -- --production --dry-run
      ```
- [ ] **The import rewrites `docs/cms-content-migration.md`** (a tracked file) with a report of the production run,
      including the production database name and Neon host name (never the password). Review it, keep a copy outside
      the repository if you want the record, then put the committed version back so production infrastructure
      details are not committed:
      ```bash
      cp docs/cms-content-migration.md ~/vineyard-production-import-report.md   # optional: a private copy
      git restore docs/cms-content-migration.md
      git status                                                                 # must show no changes
      ```
      The same applies to every `--dry-run` against production.
- [ ] Create a Neon branch, e.g. `after-import` (an instant copy to return to).
- [ ] Keep the terminal open for step 6, or close it now and load `NEON_DIRECT_URL` again then. When finished:
      `unset NEON_DIRECT_URL`.

**Migration `0005` (Amazon links) must be applied before the code that uses it is deployed**: that code reads
`books.amazon_url`, and without the column the Publications pages fall back to the built-in content and the book
editor fails. It leaves existing books without an address (the import never changes existing records), so afterwards
set each book's **Amazon product page** in `/admin/publications` and publish. Until then that book's order buttons
keep opening the site's own order form.

**Migration `0006` (PIN sign-in): keep this order, or nobody can sign in.** Accounts made before it have no PIN:

1. apply the migration (the running version is not affected);
2. each administrator sets their PIN, in their own terminal, with the direct string loaded as above:
   `DATABASE_URL="$NEON_DIRECT_URL" CMS_CONFIRM_PRODUCTION_ADMIN=neondb npm run cms:set-pin -- --production`
   (this signs them out; email and password still work until the next step);
3. deploy the code, then sign in with the PIN.

To go back, promote the previous deployment: email and password work as before.

For later migrations: create a Neon branch first, then load the direct string and migrate the same way (never with the
pooled string). Each migration file runs in a transaction; restore from the branch if anything goes wrong.

### 3. Media storage (Supabase Storage)

Supabase is used for **object storage only**; the database stays Neon. Nothing in the application creates or
changes the bucket: it is set up by hand, once.

- [ ] In the Supabase project's dashboard: **Storage → New bucket**.
      - Name: e.g. `vineyard-media` (lower case; this becomes `SUPABASE_STORAGE_BUCKET`).
      - **Public bucket: on.** The website's images are shown to every visitor. Public means anyone can *read* an
        object by its address; it does not allow anyone to upload, list or delete.
      - Recommended (defence in depth): file size limit **5 MB** (the CMS enforces 4 MB).
      - Allowed MIME types: either no restriction, or **exactly** `image/jpeg, image/png, image/webp, image/avif`.
        The CMS accepts and stores all four formats; **if `image/avif` is missing from the list, every AVIF upload is
        refused by Supabase** and the administrator only sees "The image could not be stored".
- [ ] Do **not** add storage policies that let the `anon` or `authenticated` roles insert, update or delete objects.
      The CMS uploads and deletes with the service-role key on the server only, after its own administrator checks.
- [ ] Note the project URL (**Project Settings → API**, e.g. `https://<project-ref>.supabase.co`) and the
      **secret** key from the same page. Either format works: a new secret key (`sb_secret_…`, recommended; sent to
      Supabase on the `apikey` header only) or the legacy `service_role` key (a long key starting `eyJ`; Supabase is
      deprecating these in early 2027). A publishable or `anon` key does **not** work (uploads are refused). Paste the key only into Vercel's environment variable form
      (step 4); never into the repository, a document, a chat, or any variable whose name starts with `NEXT_PUBLIC_`.
- [ ] Nothing to migrate: the 29 original images stay in `public/` and deploy with the site. **Do not upload them
      to Supabase.** Details: [cms-media-library.md](cms-media-library.md).

### 4. Environment variables (Vercel → Settings → Environment Variables, Production)

| Variable | Value | Notes |
|---|---|---|
| `DATABASE_URL` | Neon **pooled** URL (host with `-pooler`), with `sslmode=require` | Neon recommends pooled connections for serverless applications; the direct URL is only for the one-off commands in steps 2 and 6 |
| `DATABASE_POOL_MAX` | `5` (or lower) | Few connections per function instance |
| `CMS_SECRET` | A **new** random value (see below) | Hashes IP addresses (login limits, activity log, inbox) |
| `CONTACT_FORM_SECRET` | A **different new** random value (see below) | Signs the contact and checkout form tokens |
| `MEDIA_STORAGE` | `supabase` | Any other value refuses uploads |
| `SUPABASE_URL` | the project URL from step 3, `https://<project-ref>.supabase.co` | Not secret. Must be set **before the build**: it decides which image host the site allows (`next.config.ts`) |
| `SUPABASE_STORAGE_BUCKET` | the bucket name from step 3 | Not secret. Also needed at build time, as above |
| `SUPABASE_SERVICE_ROLE_KEY` | the secret key from step 3 (`sb_secret_…`, or a legacy `service_role` key `eyJ…`) | **Secret**, server-side only; any other format refuses uploads; never shown in the CMS. Never create a `NEXT_PUBLIC_` copy of it |
| `RESEND_API_KEY` | from Resend | Only once the email setup is approved ([contact-form.md](contact-form.md)); never shown in the CMS |
| `RESEND_FROM_EMAIL` | a sender on a domain verified in Resend, e.g. `Vineyard TTC <website@vineyard-ttc.vizia.co.ke>` | |
| `CONTACT_TO_EMAIL` | the owner's chosen address | Required for email: receives every enquiry and book order. No default |

**Production secrets must be generated new, for production only.** Run this twice and use one result for
`CMS_SECRET` and the other for `CONTACT_FORM_SECRET`; the two must be different:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Paste each value straight into Vercel's environment variable form and nowhere else. **Never reuse a value from
`.env.local`** or any other development or test setup, never use the same value for both, and never store them in
the repository, a document or a chat. (Changing `CMS_SECRET` later only resets the IP hashes used for sign-in limits;
changing `CONTACT_FORM_SECRET` only invalidates forms that are open at that moment.)

Not in Vercel: `DATABASE_URL_TEST`, `MEDIA_LOCAL_DIR`, and the three `CMS_CONFIRM_PRODUCTION_*` variables.

Without the Resend variables the site still works: messages and orders are saved in the inbox, marked "Email not
configured", and can be sent later from the inbox.

### 5. Deploy

- [ ] Deploy the approved commit (Vercel builds with `next build`; no migration runs).
- [ ] If the public host name differs from the one the app sees, add it to `experimental.serverActions.allowedOrigins`
      (see [contact-form.md](contact-form.md)); otherwise Next.js refuses form submissions.

### 6. First administrator

- [ ] From your machine, interactively, with the **direct** string loaded as in step 2 (`read -rs NEON_DIRECT_URL`
      if the terminal was closed). The administrator's sign-in PIN is typed, not echoed, and never logged:
      ```bash
      DATABASE_URL="$NEON_DIRECT_URL" CMS_CONFIRM_PRODUCTION_ADMIN=neondb npm run cms:create-admin -- --production
      unset NEON_DIRECT_URL
      ```
      It prints the target (`Create the first administrator in "neondb" on ep-….neon.tech`) before asking anything:
      stop if it is not your Neon endpoint. It works only while no active administrator exists. Further administrators
      are created in the CMS.

### 7. Verify (do not call the CMS operational before this passes)

- [ ] Public pages load and look as before: `/`, `/about`, `/services`, `/vineyard-insights` and the article,
      `/publications` and each book, `/contact`, `/search?q=counselling`; `/sitemap.xml` and `/robots.txt`.
- [ ] Old Joomla addresses redirect (e.g. `/index.php/about` → `/about`); unknown addresses give 404.
- [ ] `/admin` without signing in redirects to `/admin/login`; `/api/preview` without a session answers 401.
- [ ] Sign in at `/admin/login`; the dashboard shows the imported figures (7 pages, 1 article, 4 books, 4 services,
      3 team members, 29 images).
- [ ] Change a small piece of text as a draft, preview it, publish it, check the public page shows it without a
      new deployment; then restore the previous version and publish again.
- [ ] Upload a test image in `/admin/media`: its page shows "Stored in: Supabase Storage" and an address starting
      with `https://<project-ref>.supabase.co/storage/v1/object/public/<bucket>/uploads/`; the image displays in the
      library and inside an article preview. Delete it, and check in the Supabase dashboard that the object is gone
      from the bucket.
- [ ] Send the contact form: it appears in Contact Enquiries; with email configured, its status is "Email sent"
      and the email arrives at `CONTACT_TO_EMAIL`. Then delete the test message.
- [ ] Response headers include the Content-Security-Policy, `X-Frame-Options: DENY` and HSTS; `/admin` pages send
      `X-Robots-Tag: noindex` and `Cache-Control: private, no-store`.

### Rollback

- **Application:** Vercel → Deployments → promote the previous deployment (instant).
- **Database:** restore the Neon branch taken before the change. The migrations so far only add tables and
  columns, so the previous application version runs on the newer schema.
- **If the database is unreachable,** the public site keeps working from cached pages and, failing that, the
  built-in content from `lib/content` (the content as imported, without later CMS edits). The error is logged and
  never shown. The CMS itself needs the database.

## Operational notes

- **Publishing needs no deployment.** Published changes appear on the next request (cache tags are refreshed).
- **Scheduled articles** appear on their own within about a minute of their time.
- **Backups:** Neon keeps point-in-time history (depending on the plan); take a branch before risky changes. Supabase
  Storage objects are not versioned and are not covered by Neon's history; a replaced file is kept while an old
  version still refers to it. If an object removal fails, the CMS logs it and the leftover object can be deleted in
  the Supabase dashboard.
- **Changing `SUPABASE_URL` or the bucket** needs a new deployment (they are read when the site is built), and images
  already uploaded keep their old addresses.
- **Secrets** live only in Vercel's environment settings. The CMS never displays the database URL, the Supabase
  service-role key, the Resend key or the secrets.
