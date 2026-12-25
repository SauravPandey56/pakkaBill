// Usage: npm run admin:bootstrap
//
// Makes the first admin from ADMIN_BOOTSTRAP_USERNAME and ADMIN_BOOTSTRAP_PASSWORD in .env, then
// blanks both there. It works once per database. The website never reads these two values and has
// no page that makes an admin. Nothing here prints them.
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import pg from "pg";
import { z } from "zod";
import { hashPassword } from "./app-password.mjs";

const KEYS = ["ADMIN_BOOTSTRAP_USERNAME", "ADMIN_BOOTSTRAP_PASSWORD"];
const fail = (message) => { console.error(message); process.exit(1); };

// Loading .env does not replace values that the host has already set.
const hostKeys = KEYS.filter((key) => process.env[key]);
try { process.loadEnvFile(".env"); } catch { /* use the existing environment */ }
if (!process.env.DATABASE_URL) fail("DATABASE_URL is not set.");
if (KEYS.some((key) => !process.env[key])) fail(`Set ${KEYS.join(" and ")} in .env first.`);

// The username is the email address used to log in. The same rules as sign-up, with a longer password.
const parsed = z.object({
  ADMIN_BOOTSTRAP_USERNAME: z.string().trim().toLowerCase().pipe(z.email("must be an email address, which you will log in with").max(254)),
  ADMIN_BOOTSTRAP_PASSWORD: z.string().min(14, "must have at least 14 characters").max(128, "must have at most 128 characters"),
}).safeParse(process.env);
if (!parsed.success) fail(parsed.error.issues.map((issue) => `${issue.path[0]} ${issue.message}.`).join("\n"));
const { ADMIN_BOOTSTRAP_USERNAME: email, ADMIN_BOOTSTRAP_PASSWORD: password } = parsed.data;

// .env drops part of some values: what follows a #, or a quote inside the quotes. The account would
// then have a password nobody knows, so it must read exactly as it was written.
if (!hostKeys.includes("ADMIN_BOOTSTRAP_PASSWORD")) {
  const written = [...readFileSync(".env", "utf8").matchAll(/^[ \t]*(?:export[ \t]+)?ADMIN_BOOTSTRAP_PASSWORD[ \t]*=(.*)$/gm)].at(-1)?.[1].trim();
  if (!["", "'", '"', "`"].some((quote) => written === quote + password + quote) || /^(['"`]).*\1$/.test(password)) {
    fail("ADMIN_BOOTSTRAP_PASSWORD would not be saved the way it is written in .env, where #, quotes and \\ have a special meaning.\nPut it in one pair of single quotes, with no single quote in the password and nothing after it. Nothing was changed.");
  }
}

async function createFirstAdmin(client) {
  // One run at a time, so that two cannot both find no admin.
  await client.query(`SELECT pg_advisory_xact_lock(hashtext('admin.bootstrap'))`);
  const { rows: [found] } = await client.query(
    `SELECT EXISTS (SELECT 1 FROM "User" WHERE "role" = 'ADMIN') OR EXISTS (SELECT 1 FROM "AuditLog" WHERE "action" = 'admin.bootstrap') AS "done",
            EXISTS (SELECT 1 FROM "User" WHERE "email" = $1) AS "taken"`, [email]);
  if (found.done) throw new Error(`The first admin was already made for this database. Nothing was changed.\nDelete ${KEYS.join(" and ")}: they do nothing now.\nTo add an admin, use Users in the admin area, or npm run admin:grant.`);
  if (found.taken) throw new Error("That address already has an account. Nothing was changed. Use npm run admin:grant to make it an admin.");
  const id = randomUUID();
  await client.query(
    `INSERT INTO "User" ("id", "email", "name", "passwordHash", "role", "emailVerifiedAt", "createdAt", "updatedAt")
     SELECT $1, $2, 'Admin', $3, 'ADMIN', t, t, t FROM (SELECT now() AT TIME ZONE 'UTC' AS t) AS clock`, [id, email, await hashPassword(password)]);
  // This entry also marks the bootstrap as used, even if the account is removed later.
  await client.query(
    `INSERT INTO "AuditLog" ("id", "action", "targetType", "targetId", "createdAt") VALUES ($1, 'admin.bootstrap', 'User', $2, now() AT TIME ZONE 'UTC')`, [randomUUID(), id]);
}

/** Blanks the two values in .env and leaves every other line as it was. Returns whether that worked. */
function clearCredentials() {
  try {
    const before = readFileSync(".env", "utf8");
    const after = before.replace(/^([ \t]*(?:export[ \t]+)?ADMIN_BOOTSTRAP_(?:USERNAME|PASSWORD)[ \t]*=).*$/gm, '$1""');
    const [was, is] = [parseEnv(before), parseEnv(after)];
    // A value spread over several lines cannot be blanked this way, and no other setting may change.
    if (KEYS.some((key) => was[key]?.includes("\n")) || Object.keys(was).join() !== Object.keys(is).join() || Object.keys(is).some((key) => is[key] !== (KEYS.includes(key) ? "" : was[key]))) return false;
    writeFileSync(".env", after);
    return true;
  } catch {
    return false;
  }
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await client.connect();
  await client.query("BEGIN");
  await createFirstAdmin(client);
  await client.query("COMMIT");
  console.log("The first admin account is ready.");
  if (clearCredentials() && !hostKeys.length) console.log("Both bootstrap values are now blank in .env.");
  else console.log(`They no longer work, but delete ${KEYS.join(" and ")} yourself from ${hostKeys.length ? "your host's settings" : ".env"}.`);
  console.log(process.env.ADMIN_ROUTE_SECRET ? "Log in at /login, then choose Admin in the menu." : "Set ADMIN_ROUTE_SECRET as well: the admin pages are off without it.");
} catch (error) {
  // Closing the connection rolls back. The message never holds the username, a password or the database address.
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
