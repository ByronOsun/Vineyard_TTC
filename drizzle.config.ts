import { defineConfig } from "drizzle-kit";

/**
 * drizzle-kit is used only to GENERATE SQL migrations from lib/db/schema.ts (`npm run db:generate`).
 * Migrations are applied with `npm run db:migrate` (scripts/cms/db-migrate.ts), which refuses non-local
 * databases unless explicitly confirmed. Builds and deployments never run migrations.
 */
export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL ?? "postgres://vineyard:vineyard_dev_only@127.0.0.1:5434/vineyard_cms" },
  strict: true,
  verbose: true,
});
