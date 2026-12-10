/**
 * Applies the SQL migrations in drizzle/ to the database in DATABASE_URL.
 *
 *   npm run db:migrate                         local Docker database (default .env.local)
 *   npm run db:migrate -- --production         a remote database (Neon): ALSO requires
 *                                              CMS_CONFIRM_PRODUCTION_MIGRATION=<database name>
 *
 * Never runs during builds or deployments. See docs/cms-deployment.md for the production procedure
 * (backup/branch first, then migrate, then deploy).
 */
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDatabase, databaseUrl, isLocalDatabase } from "../../lib/db/client";

async function main() {
  const url = databaseUrl();
  const target = new URL(url);
  const dbName = target.pathname.replace(/^\//, "");
  const remote = !isLocalDatabase(url);

  if (remote) {
    const flag = process.argv.includes("--production");
    const confirm = process.env.CMS_CONFIRM_PRODUCTION_MIGRATION;
    if (!flag || confirm !== dbName) {
      console.error(
        `Refusing to migrate the remote database "${dbName}" on ${target.hostname}.\n` +
          `Run with --production and CMS_CONFIRM_PRODUCTION_MIGRATION=${dbName} after taking a backup (docs/cms-deployment.md).`,
      );
      process.exit(1);
    }
  }

  const { db, sql } = createDatabase(url, { max: 1 });
  console.log(`Migrating ${remote ? "REMOTE" : "local"} database "${dbName}" on ${target.hostname}…`);
  await migrate(db, { migrationsFolder: "drizzle" });
  console.log("Migrations applied.");
  await sql.end();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
