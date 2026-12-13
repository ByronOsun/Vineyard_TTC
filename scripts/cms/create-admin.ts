/**
 * Creates the FIRST administrator. There is no registration page and no default account.
 *
 *   npm run cms:create-admin
 *
 * - Asks for name, email and sign-in PIN interactively (the PIN is not echoed and never logged).
 * - Works only while no active administrator exists; after that, administrators are created in the CMS
 *   (Administrators page) by an administrator.
 * - Refuses remote (production) databases unless run with --production and
 *   CMS_CONFIRM_PRODUCTION_ADMIN=<database name> (a separate, approved step: docs/cms-authentication.md).
 */
import { createDatabase, databaseUrl, isLocalDatabase } from "../../lib/db/client";
import { normalisePin, PIN_MAX, PIN_MIN } from "../../lib/auth/pin";
import { AdminError, countActiveAdmins, createAdmin } from "../../lib/auth/service";
import { ask, safeMessage } from "./prompt";

async function main() {
  if (!process.stdin.isTTY) {
    console.error("Run this command in an interactive terminal (the PIN is typed, never passed as an argument).");
    process.exit(1);
  }
  const url = databaseUrl();
  const target = new URL(url);
  const dbName = target.pathname.slice(1);
  if (!isLocalDatabase(url) && !(process.argv.includes("--production") && process.env.CMS_CONFIRM_PRODUCTION_ADMIN === dbName)) {
    console.error(`Refusing to create an administrator in the remote database "${dbName}" on ${target.hostname} (docs/cms-authentication.md).`);
    process.exit(1);
  }

  const { db, sql } = createDatabase(url, { max: 1 });
  try {
    if ((await countActiveAdmins(db)) > 0) {
      console.error("An administrator already exists. Create further administrators in the CMS (Administrators page).");
      process.exitCode = 1;
      return;
    }
    console.log(`Create the first administrator in "${dbName}" on ${target.hostname}.\n`);
    const name = await ask("Name: ");
    const email = await ask("Email address: ");
    const pin = normalisePin(await ask(`Sign-in PIN (${PIN_MIN} to ${PIN_MAX} digits, not shown): `, true));
    const confirm = normalisePin(await ask("Repeat the PIN: ", true));
    if (pin !== confirm) {
      console.error("The PINs do not match. Nothing was created.");
      process.exitCode = 1;
      return;
    }
    const admin = await createAdmin(db, { name, email, pin }, null);
    console.log(`\nCreated administrator ${admin.email}. Sign in at /admin/login.`);
  } catch (e) {
    console.error(e instanceof AdminError ? e.message : safeMessage(e));
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

main();
