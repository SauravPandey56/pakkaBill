// Usage: npm run admin:grant -- person@example.com their.username
//
// Makes an existing account an admin, who then logs in only with that username. For the very first admin there is also npm run admin:bootstrap.
// Whoever runs this needs the database address, which only the people who run the server have.
import { randomUUID } from "node:crypto";
import pg from "pg";
import { adminUsername } from "./app-password.mjs";

try { process.loadEnvFile(".env"); } catch { /* use the existing environment */ }

const fail = (message) => { console.error(message); process.exit(1); };
const email = process.argv[2]?.trim().toLowerCase();
if (!email || process.argv.length !== 4) fail("Usage: npm run admin:grant -- person@example.com their.username");
const username = adminUsername.safeParse(process.argv[3]);
if (!username.success) fail(`Username: ${username.error.issues[0].message}. Nothing was changed.`);
if (!process.env.DATABASE_URL) fail("DATABASE_URL is not set.");

/** Returns what to tell the person who ran this. Every row exists only because its email was verified. */
async function grant(client) {
  const { rows: [user] } = await client.query(`SELECT "id", "role", "status", "passwordHash" IS NOT NULL AS "hasPassword" FROM "User" WHERE "email" = $1 FOR UPDATE`, [email]);
  if (!user) throw new Error(`No account found for ${email}. Sign up and verify the email first.`);
  if (user.status !== "ACTIVE") throw new Error(`${email} is suspended. Nothing was changed.`);
  if (user.role === "ADMIN") return `${email} is already an admin. Nothing was changed. To set their username, run npm run admin:username.`;
  await client.query(`UPDATE "User" SET "role" = 'ADMIN', "adminUsername" = $2, "updatedAt" = now() AT TIME ZONE 'UTC' WHERE "id" = $1`, [user.id, username.data]);
  // Sessions opened before the change must not turn into admin sessions.
  await client.query(`DELETE FROM "Session" WHERE "userId" = $1`, [user.id]);
  await client.query(
    `INSERT INTO "AuditLog" ("id", "action", "targetType", "targetId", "metadata", "createdAt") VALUES ($1, 'admin.role.grant_from_server', 'User', $2, $3, now() AT TIME ZONE 'UTC')`,
    [randomUUID(), user.id, JSON.stringify({ before: { role: user.role }, role: "ADMIN" })]);
  return `${email} is now an admin and has been signed out everywhere. They log in at the admin address with the username, not with email or Google.\n${user.hasPassword ? "If their password has fewer than 14 characters" : "They have no password yet"}, run npm run admin:password.`;
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
try {
  await client.connect();
  await client.query("BEGIN");
  const message = await grant(client);
  await client.query("COMMIT");
  console.log(message);
} catch (error) {
  // Closing the connection rolls back. The message never holds the address or password.
  console.error(error.code === "23505" ? "Another admin has that username. Nothing was changed." : error.message);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
