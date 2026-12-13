/**
 * Sets the sign-in PIN of an EXISTING administrator: the first PIN of an account made before PIN sign-in, or a new one
 * when a PIN was forgotten.
 *
 *   npm run cms:set-pin
 *
 * - Asks for the account's email address and the PIN interactively (the PIN is not echoed and never logged).
 * - Changes nothing else: the account, its name and its earlier password stay as they are. It is signed out everywhere.
 * - Refuses remote (production) databases unless run with --production and
 *   CMS_CONFIRM_PRODUCTION_ADMIN=<database name> (a separate, approved step: docs/cms-authentication.md).
 */
import { createDatabase, databaseUrl, isLocalDatabase } from "../../lib/db/client";
import { normalisePin, PIN_MAX, PIN_MIN } from "../../lib/auth/pin";
import { AdminError, setPinFromCommandLine } from "../../lib/auth/service";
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
    console.error(`Refusing to change an administrator in the remote database "${dbName}" on ${target.hostname} (docs/cms-authentication.md).`);
    process.exit(1);
  }
  const { db, sql } = createDatabase(url, { max: 1 });
  try {
    console.log(`Set an administrator's sign-in PIN in "${dbName}" on ${target.hostname}.\n`);
    const email = await ask("The administrator's email address: ");
    const pin = normalisePin(await ask(`New PIN (${PIN_MIN} to ${PIN_MAX} digits, not shown): `, true));
    const confirm = normalisePin(await ask("Repeat the PIN: ", true));
    if (pin !== confirm) {
      console.error("The PINs do not match. Nothing was changed.");
      process.exitCode = 1;
      return;
    }
    await setPinFromCommandLine(db, email, pin);
    console.log("\nThe PIN is set. The administrator can sign in with it at /admin/login.");
  } catch (e) {
    console.error(e instanceof AdminError ? e.message : safeMessage(e));
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

main();
