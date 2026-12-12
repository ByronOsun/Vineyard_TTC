# CMS deployment

> **Status: not deployed.** Everything described here has been built and tested locally only. No production
> database, Blob store, environment variable, DNS record, email setting or administrator account has been created or
> changed, and nothing has been pushed to GitHub. **Each production step below needs explicit approval from the owner
> first.** Do not treat the production CMS as operational until the verification at the end has been completed.

## Environments

| | Development (local) | Production (Vercel) |
|---|---|---|
| Application | `npm run dev`, or `npm run build && npm start` | Vercel project for `vineyard-ttc.vizia.co.ke` |
| Database | Docker PostgreSQL 17 (`compose.yaml`, port 5434) | Neon PostgreSQL (pooled connection, TLS) |
| Media uploads | `.media/` (gitignored) | Vercel Blob |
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

## Safety rules built into the tooling

- **Migrations never run during `next build` or a deployment.** `npm run build` is plain `next build`. Migrations
  are applied by a person, from their machine, before the deployment that needs them.
- `npm run db:migrate`, `npm run cms:import` and `npm run cms:create-admin` **refuse a remote database** unless
  run with `--production` **and** the matching confirmation variable set to the database name:
  `CMS_CONFIRM_PRODUCTION_MIGRATION`, `CMS_CONFIRM_PRODUCTION_IMPORT`, `CMS_CONFIRM_PRODUCTION_ADMIN`. Set these only
  in the shell for that one command, never in Vercel.
- The import never overwrites existing records; it can be re-run to verify.
- There is no default administrator and no registration page; the first administrator is created interactively.

## Deployment checklist (for when it is approved)

Work through the steps in order. Tick each one only when its check passes.

### 1. Before starting

- [ ] Owner approval for each production step below (database, data import, Blob, environment variables, email,
      first administrator, deployment).
- [ ] Local verification passes on the commit to deploy: `npm run lint`, `npm run typecheck`, `npm test`,
      `npm run test:db`, `npm run build` (results in [cms-testing-report.md](cms-testing-report.md)).
- [ ] The commit is pushed to the GitHub repository Vercel deploys from (needs approval: nothing has been pushed).

### 2. Database (Neon)

- [ ] Create the database: Vercel → Storage → Neon (or neon.tech), in a region close to the Vercel functions.
- [ ] Copy the **pooled** connection string, with `sslmode=require`.
- [ ] From your machine, with the production URL only in that shell, apply the migrations
      (`drizzle/0000` … `0003`):
      ```bash
      DATABASE_URL='postgres://…-pooler….neon.tech/neondb?sslmode=require' \
      CMS_CONFIRM_PRODUCTION_MIGRATION=neondb \
      npm run db:migrate -- --production
      ```
- [ ] Import the site content once (same shell):
      ```bash
      CMS_CONFIRM_PRODUCTION_IMPORT=neondb npm run cms:import -- --production
      ```
      Check its summary: 0 errors, every record verified, 29 images mapped (as in
      [cms-content-migration.md](cms-content-migration.md)).
- [ ] Create a Neon branch, e.g. `after-import` (an instant copy to return to).

For later migrations: create a Neon branch first, then migrate the same way. Each migration file runs in a
transaction; restore from the branch if anything goes wrong.

### 3. Media storage (Vercel Blob)

- [ ] Vercel → Storage → Create → Blob, connected to this project. Vercel adds `BLOB_READ_WRITE_TOKEN`.
- [ ] Nothing to migrate: the 29 original images stay in `public/` and deploy with the site. **Do not upload them
      to Blob.** Details: [cms-media-library.md](cms-media-library.md).

### 4. Environment variables (Vercel → Settings → Environment Variables, Production)

| Variable | Value | Notes |
|---|---|---|
| `DATABASE_URL` | Neon pooled URL with `sslmode=require` | |
| `DATABASE_POOL_MAX` | `5` (or lower) | Few connections per function instance |
| `CMS_SECRET` | 32+ random characters | Hashes IP addresses (login limits, activity log, inbox). Generate: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `CONTACT_FORM_SECRET` | 32+ random characters, different from `CMS_SECRET` | Signs the contact and checkout form tokens |
| `MEDIA_STORAGE` | `blob` | |
| `BLOB_READ_WRITE_TOKEN` | added by Vercel in step 3 | Never shown in the CMS |
| `RESEND_API_KEY` | from Resend | Only once the email setup is approved ([contact-form.md](contact-form.md)); never shown in the CMS |
| `RESEND_FROM_EMAIL` | a sender on a domain verified in Resend, e.g. `Vineyard TTC <website@vineyard-ttc.vizia.co.ke>` | |
| `CONTACT_TO_EMAIL` | `info@vineyardttc.co.ke` (default) | Where notification emails go |

Not in Vercel: `DATABASE_URL_TEST`, `MEDIA_LOCAL_DIR`, and the three `CMS_CONFIRM_PRODUCTION_*` variables.

Without the Resend variables the site still works: messages and orders are saved in the inbox, marked "Email not
configured", and can be sent later from the inbox.

### 5. Deploy

- [ ] Deploy the approved commit (Vercel builds with `next build`; no migration runs).
- [ ] If the public host name differs from the one the app sees, add it to `experimental.serverActions.allowedOrigins`
      (see [contact-form.md](contact-form.md)); otherwise Next.js refuses form submissions.

### 6. First administrator

- [ ] From your machine, interactively (the password is typed, not echoed, and never logged):
      ```bash
      DATABASE_URL='postgres://…neon.tech/neondb?sslmode=require' \
      CMS_CONFIRM_PRODUCTION_ADMIN=neondb \
      npm run cms:create-admin -- --production
      ```
      It works only while no active administrator exists. Further administrators are created in the CMS.

### 7. Verify (do not call the CMS operational before this passes)

- [ ] Public pages load and look as before: `/`, `/about`, `/services`, `/vineyard-insights` and the article,
      `/publications` and each book, `/contact`, `/search?q=counselling`; `/sitemap.xml` and `/robots.txt`.
- [ ] Old Joomla addresses redirect (e.g. `/index.php/about` → `/about`); unknown addresses give 404.
- [ ] `/admin` without signing in redirects to `/admin/login`; `/api/preview` without a session answers 401.
- [ ] Sign in at `/admin/login`; the dashboard shows the imported figures (7 pages, 1 article, 4 books, 4 services,
      3 team members, 29 images).
- [ ] Change a small piece of text as a draft, preview it, publish it, check the public page shows it without a
      new deployment; then restore the previous version and publish again.
- [ ] Upload a test image in `/admin/media` (it gets a `…blob.vercel-storage.com` address), then delete it.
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
- **Backups:** Neon keeps point-in-time history (depending on the plan); take a branch before risky changes. Blob
  files are not versioned; a replaced file is kept while an old version still refers to it.
- **Secrets** live only in Vercel's environment settings. The CMS never displays the database URL, the Blob token,
  the Resend key or the secrets.
