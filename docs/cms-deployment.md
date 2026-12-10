# CMS deployment

> **Status: not deployed.** Everything described here has been built and tested locally only. No production
> database, Blob store, environment variable, DNS record or administrator account has been created or changed.
> Each production step below needs explicit approval from the owner first.

This document grows with each stage. Current scope: the database (Stage 1).

## Environments

| | Development | Production |
|---|---|---|
| Database | Docker PostgreSQL 17 (`compose.yaml`, port 5434) | Neon PostgreSQL |
| Media storage | Local filesystem (`.media/`, gitignored) | Vercel Blob |
| Configuration | `.env.local` (gitignored) | Vercel → Settings → Environment Variables |

All variables are documented in [`.env.example`](../.env.example). Never commit real values.

## Local setup

```bash
npm install
npm run db:up         # start PostgreSQL (Docker)
npm run db:migrate    # create the tables
npm run cms:import    # import the existing site content (idempotent), writes docs/cms-content-migration.md
npm run test:db       # database integration tests (separate vineyard_cms_test database)
```

`.env.local` needs `DATABASE_URL` and `DATABASE_URL_TEST` (values in `.env.example`, matching `compose.yaml`).

## Production database (Neon) — procedure, for when it is approved

Migrations **never** run during `next build` or a Vercel deployment. They are applied deliberately, by a person,
before the deployment that needs them:

1. **Create the database.** In Vercel → Storage, add Neon (or create a project at neon.tech). Use the **pooled**
   connection string with `sslmode=require` as `DATABASE_URL` in Vercel's environment variables (Production, and
   separately a Neon branch for Preview if wanted).
2. **Back up first.** For an existing database, create a Neon branch (an instant copy) before migrating:
   Neon console → Branches → Create branch from `main`.
3. **Migrate from your machine**, with the production URL only in that shell:
   ```bash
   DATABASE_URL='postgres://…neon.tech/neondb?sslmode=require' \
   CMS_CONFIRM_PRODUCTION_MIGRATION=neondb \
   npm run db:migrate -- --production
   ```
   Without `--production` **and** `CMS_CONFIRM_PRODUCTION_MIGRATION` equal to the database name, the command refuses.
4. **Import the content once** (same shell, separate confirmation):
   ```bash
   CMS_CONFIRM_PRODUCTION_IMPORT=neondb npm run cms:import -- --production
   ```
   The import never overwrites existing records; it can be re-run safely to verify.
5. **Deploy** the application (later stages add Blob storage, the first administrator and the remaining variables).

If a migration fails, nothing is half-applied inside a migration file (each runs in a transaction); restore from the
branch taken in step 2 if needed.
