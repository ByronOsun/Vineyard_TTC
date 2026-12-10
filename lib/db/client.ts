import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/**
 * Database connection (PostgreSQL through the `postgres` driver, Drizzle ORM on top).
 * - Development: local Docker PostgreSQL (compose.yaml), DATABASE_URL in .env.local.
 * - Production: Neon PostgreSQL, DATABASE_URL set in the host's environment settings.
 *
 * This module has no `server-only` import so that CLI scripts (migrations, content import, admin bootstrap)
 * can use it. Application code imports it through lib/db/index.ts, which is server-only.
 */
export type Database = PostgresJsDatabase<typeof schema>;

let cached: { db: Database; sql: postgres.Sql } | undefined;

export function databaseUrl(): string {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set (see .env.example and docs/cms-deployment.md).");
  return url;
}

/** True when the URL points at this machine (local Docker PostgreSQL). */
export function isLocalDatabase(url: string): boolean {
  const host = new URL(url).hostname;
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

export function createDatabase(url = databaseUrl(), options: postgres.Options<Record<string, never>> = {}) {
  const sql = postgres(url, {
    // Serverless-friendly defaults: few connections, short idle time. Neon requires TLS (sslmode in the URL).
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: false,
    onnotice: () => {},
    ...options,
  });
  return { db: drizzle(sql, { schema }), sql };
}

/** Shared connection for the application process. */
export function getDatabase(): Database {
  cached ??= createDatabase();
  return cached.db;
}

export { schema };
