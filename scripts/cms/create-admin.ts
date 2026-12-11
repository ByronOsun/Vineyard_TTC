/**
 * Creates the FIRST administrator (a Super Administrator). There is no registration page and no default account.
 *
 *   npm run cms:create-admin
 *
 * - Asks for name, email and password interactively (the password is not echoed and never logged).
 * - Works only while no active Super Administrator exists; after that, administrators are created in the CMS
 *   (Administrators page) by a Super Administrator.
 * - Refuses remote (production) databases unless run with --production and
 *   CMS_CONFIRM_PRODUCTION_ADMIN=<database name> (a separate, approved step: docs/cms-authentication.md).
 */
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { createDatabase, databaseUrl, isLocalDatabase } from "../../lib/db/client";
import { AdminError, countActiveSuperAdmins, createAdmin } from "../../lib/auth/service";

function ask(question: string, hidden = false): Promise<string> {
  let muted = false;
  const output = new Writable({
    write(chunk, _enc, done) {
      if (!muted) process.stdout.write(chunk);
      done();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer);
    });
    muted = hidden;
  });
}

async function main() {
  if (!process.stdin.isTTY) {
    console.error("Run this command in an interactive terminal (the password is typed, never passed as an argument).");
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
    if ((await countActiveSuperAdmins(db)) > 0) {
      console.error("A Super Administrator already exists. Create further administrators in the CMS (Administrators page).");
      process.exitCode = 1;
      return;
    }
    console.log(`Create the first Super Administrator in "${dbName}" on ${target.hostname}.\n`);
    const name = await ask("Name: ");
    const email = await ask("Email address: ");
    const password = await ask("Password (at least 12 characters, not shown): ", true);
    const confirm = await ask("Repeat the password: ", true);
    if (password !== confirm) {
      console.error("The passwords do not match. Nothing was created.");
      process.exitCode = 1;
      return;
    }
    const admin = await createAdmin(db, { name, email, password, role: "super_admin" }, null);
    console.log(`\nCreated Super Administrator ${admin.email}. Sign in at /admin/login.`);
  } catch (e) {
    console.error(e instanceof AdminError ? e.message : e);
    process.exitCode = 1;
  } finally {
    await sql.end();
  }
}

main();
