// Usage: npm run admin:password
//
// Sets a new password for an admin who cannot log in. It asks for everything, so the password never
// reaches a file or the shell history, and shows nothing while it is typed. The role, the account's
// data and the audit log stay as they are; the change itself is added to the log.
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import pg from "pg";
import { hashPassword } from "./app-password.mjs";

const fail = (message) => { console.error(message); process.exit(1); };
if (process.argv.length > 2) fail("Run npm run admin:password with nothing after it. It asks for the address and the password.");
if (!process.stdin.isTTY) fail("Run this in a terminal window and type the password there.");
try { process.loadEnvFile(".env"); } catch { /* use the existing environment */ }
if (!process.env.DATABASE_URL) fail("DATABASE_URL is not set.");

let hidden = false;
let asking = true;
const screen = new Writable({ write(chunk, _encoding, done) { if (!hidden) process.stdout.write(chunk); done(); } });
// No history, or the up arrow would fill in the second password from the first.
const terminal = createInterface({ input: process.stdin, output: screen, terminal: true, historySize: 0 });
terminal.on("close", () => { if (asking) fail("\nCancelled. Nothing was changed."); });

async function ask(question, secret = false) {
  const answer = terminal.question(question);
  hidden = secret;
  const text = await answer;
  hidden = false;
  if (secret) process.stdout.write("\n");
  return text;
}

const IS_ADMIN = `"email" = $1 AND "role" = 'ADMIN' AND "status" = 'ACTIVE'`;
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await client.connect();
  const email = (await ask("Admin email address: ")).trim().toLowerCase();
  if (!(await client.query(`SELECT 1 FROM "User" WHERE ${IS_ADMIN}`, [email])).rowCount) throw new Error("No active admin has that address. Nothing was changed.");
  const password = await ask("New password, 14 to 128 characters (nothing shows as you type): ", true);
  if (password.length < 14 || password.length > 128) throw new Error(`That has ${password.length} characters, not 14 to 128. Nothing was changed.`);
  if ((await ask("The same password again: ", true)) !== password) throw new Error("The two passwords are different. Nothing was changed.");
  asking = false;

  const passwordHash = await hashPassword(password);
  await client.query("BEGIN");
  const { rows: [user] } = await client.query(`UPDATE "User" SET "passwordHash" = $2, "updatedAt" = now() AT TIME ZONE 'UTC' WHERE ${IS_ADMIN} RETURNING "id"`, [email, passwordHash]);
  if (!user) throw new Error("That account stopped being an active admin just now. Nothing was changed.");
  // Whoever was logged in with the old password is not any more.
  await client.query(`DELETE FROM "Session" WHERE "userId" = $1`, [user.id]);
  await client.query(
    `INSERT INTO "AuditLog" ("id", "action", "targetType", "targetId", "createdAt") VALUES ($1, 'admin.password.reset_from_server', 'User', $2, now() AT TIME ZONE 'UTC')`, [randomUUID(), user.id]);
  await client.query("COMMIT");
  console.log("The new password is saved, and the account is signed out everywhere. Log in at /login or at your admin address.");
} catch (error) {
  // Closing the connection rolls back. The message never holds the password.
  console.error(error.message);
  process.exitCode = 1;
} finally {
  asking = false;
  terminal.close();
  await client.end().catch(() => {});
}
