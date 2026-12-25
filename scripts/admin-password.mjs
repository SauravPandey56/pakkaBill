// Usage: npm run admin:password
//
// Sets a new password for an admin who cannot log in. It asks for everything, so the password never
// reaches a file or the shell history, and shows nothing while it is typed. The role, the username,
// the account's data and the audit log stay as they are; the change itself is added to the log.
import { randomUUID } from "node:crypto";
import pg from "pg";
import { hashPassword } from "./app-password.mjs";
import { fail, openTerminal } from "./terminal.mjs";

const { ask, close } = openTerminal();
try { process.loadEnvFile(".env"); } catch { /* use the existing environment */ }
if (!process.env.DATABASE_URL) fail("DATABASE_URL is not set.");

const IS_ADMIN = `("adminUsername" = $1 OR "email" = $1) AND "role" = 'ADMIN' AND "status" = 'ACTIVE'`;
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await client.connect();
  const login = (await ask("Admin username or email address: ")).trim().toLowerCase();
  if (!(await client.query(`SELECT 1 FROM "User" WHERE ${IS_ADMIN}`, [login])).rowCount) throw new Error("No active admin has that username or address. Nothing was changed.");
  const password = await ask("New password, 14 to 128 characters (nothing shows as you type): ", true);
  if (password.length < 14 || password.length > 128) throw new Error(`That has ${password.length} characters, not 14 to 128. Nothing was changed.`);
  if ((await ask("The same password again: ", true)) !== password) throw new Error("The two passwords are different. Nothing was changed.");
  close();

  const passwordHash = await hashPassword(password);
  await client.query("BEGIN");
  const { rows: [user] } = await client.query(`UPDATE "User" SET "passwordHash" = $2, "updatedAt" = now() AT TIME ZONE 'UTC' WHERE ${IS_ADMIN} RETURNING "id", "adminUsername"`, [login, passwordHash]);
  if (!user) throw new Error("That account stopped being an active admin just now. Nothing was changed.");
  // Whoever was logged in with the old password is not any more.
  await client.query(`DELETE FROM "Session" WHERE "userId" = $1`, [user.id]);
  await client.query(
    `INSERT INTO "AuditLog" ("id", "action", "targetType", "targetId", "createdAt") VALUES ($1, 'admin.password.reset_from_server', 'User', $2, now() AT TIME ZONE 'UTC')`, [randomUUID(), user.id]);
  await client.query("COMMIT");
  console.log(`The new password is saved, and the account is signed out everywhere. Log in ${user.adminUsername ? "at your admin address with the username" : "at /login with the email address"}.`);
} catch (error) {
  // Closing the connection rolls back. The message never holds the password.
  console.error(error.message);
  process.exitCode = 1;
} finally {
  close();
  await client.end().catch(() => {});
}
