// Usage: npm run admin:username
//
// Gives an existing admin a username, or changes it. From then on the account logs in only with that
// username, at the admin address: its email, an emailed reset and Google stop working for it. The
// password, the role, the account's data and the audit log stay as they are; the change is added to the log.
import { randomUUID } from "node:crypto";
import pg from "pg";
import { adminUsername } from "./app-password.mjs";
import { fail, openTerminal } from "./terminal.mjs";

const { ask, close } = openTerminal();
try { process.loadEnvFile(".env"); } catch { /* use the existing environment */ }
if (!process.env.DATABASE_URL) fail("DATABASE_URL is not set.");
if (!process.env.ADMIN_ROUTE_SECRET) fail("Set ADMIN_ROUTE_SECRET first. A username works only at the admin address, which is off without it.");

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await client.connect();
  const login = (await ask("Admin email address, or current username: ")).trim().toLowerCase();
  const { rows: [admin] } = await client.query(
    `SELECT "id", "adminUsername", "passwordHash" IS NOT NULL AS "hasPassword" FROM "User" WHERE ("adminUsername" = $1 OR "email" = $1) AND "role" = 'ADMIN' AND "status" = 'ACTIVE'`, [login]);
  if (!admin) throw new Error("No active admin has that username or address. Nothing was changed.");
  if (!admin.hasPassword) throw new Error("This admin has no password, so a username would lock them out. Run npm run admin:password first. Nothing was changed.");
  const parsed = adminUsername.safeParse(await ask("New username: "));
  if (!parsed.success) throw new Error(`${parsed.error.issues[0].message}. Nothing was changed.`);
  const username = parsed.data;
  if (username === admin.adminUsername) throw new Error("That is the username already. Nothing was changed.");
  console.log(`\nThis admin will log in only as ${username}, at the admin address, with the same password as now.\nEmail login, emailed password resets and Google will stop working for this account.`);
  if ((await ask("Type yes to save it: ")).trim().toLowerCase() !== "yes") throw new Error("Nothing was changed.");
  close();

  await client.query("BEGIN");
  const { rowCount } = await client.query(
    `UPDATE "User" SET "adminUsername" = $2, "updatedAt" = now() AT TIME ZONE 'UTC' WHERE "id" = $1 AND "role" = 'ADMIN' AND "status" = 'ACTIVE' AND "passwordHash" IS NOT NULL`, [admin.id, username]);
  if (!rowCount) throw new Error("That account changed just now. Nothing was changed by this command.");
  // Sessions that were opened with the email end here.
  await client.query(`DELETE FROM "Session" WHERE "userId" = $1`, [admin.id]);
  await client.query(
    `INSERT INTO "AuditLog" ("id", "action", "targetType", "targetId", "createdAt") VALUES ($1, 'admin.username.set_from_server', 'User', $2, now() AT TIME ZONE 'UTC')`, [randomUUID(), admin.id]);
  await client.query("COMMIT");
  console.log("The username is saved, and the account is signed out everywhere. Log in at your admin address.");
} catch (error) {
  // Closing the connection rolls back.
  console.error(error.code === "23505" ? "Another admin has that username. Nothing was changed." : error.message);
  process.exitCode = 1;
} finally {
  close();
  await client.end().catch(() => {});
}
