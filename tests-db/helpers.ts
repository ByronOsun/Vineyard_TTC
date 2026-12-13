import { migrate } from "drizzle-orm/postgres-js/migrator";
import { pinProblem } from "@/lib/auth/pin";
import { createDatabase, isLocalDatabase } from "@/lib/db/client";

/** The integration test database: must be local and named *_test, because it is wiped. */
export function testDatabaseUrl(): string {
  const url = process.env.DATABASE_URL_TEST;
  if (!url) throw new Error("DATABASE_URL_TEST is not set (see .env.example). Start the database with `npm run db:up`.");
  const name = new URL(url).pathname.slice(1);
  if (!isLocalDatabase(url) || !name.endsWith("_test")) throw new Error(`Refusing to reset "${name}": the test database must be local and end in _test.`);
  return url;
}

/** Drops everything in the test database and applies all migrations from scratch. */
export async function resetTestDatabase() {
  const { db, sql } = createDatabase(testDatabaseUrl(), { max: 2 });
  await sql.unsafe("DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;");
  await migrate(db, { migrationsFolder: "drizzle" });
  return { db, sql };
}

let pinCounter = 0;
/** A different acceptable PIN every time (two administrators cannot share one). */
export function uniquePin(): string {
  for (;;) {
    const pin = `7${String((pinCounter += 7919) % 1_000_000).padStart(6, "0")}48`;
    if (!pinProblem(pin)) return pin;
  }
}
