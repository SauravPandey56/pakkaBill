// Usage: npm run admin:grant -- person@example.com
//
// Makes an existing account an admin. For the very first admin there is also npm run admin:bootstrap.
// Whoever runs this needs the database address, which only the people who run the server have.
import { randomUUID } from "node:crypto";
import pg from "pg";

try { process.loadEnvFile(".env"); } catch { /* use the existing environment */ }

const fail = (message) => { console.error(message); process.exit(1); };
const email = process.argv[2]?.trim().toLowerCase();
if (!email || process.argv.length > 3) fail("Usage: npm run admin:grant -- person@example.com");
if (!process.env.DATABASE_URL) fail("DATABASE_URL is not set.");

/** Returns what to tell the person who ran this. Every row exists only because its email was verified. */
async function grant(client) {
  const { rows: [user] } = await client.query(`SELECT "id", "role", "status" FROM "User" WHERE "email" = $1 FOR UPDATE`, [email]);
  if (!user) throw new Error(`No account found for ${email}. Sign up and verify the email first.`);
  if (user.status !== "ACTIVE") throw new Error(`${email} is suspended. Nothing was changed.`);
  if (user.role === "ADMIN") return `${email} is already an admin. Nothing was changed.`;
  await client.query(`UPDATE "User" SET "role" = 'ADMIN', "updatedAt" = now() AT TIME ZONE 'UTC' WHERE "id" = $1`, [user.id]);
  // Sessions opened before the change must not turn into admin sessions.
  await client.query(`DELETE FROM "Session" WHERE "userId" = $1`, [user.id]);
  await client.query(
    `INSERT INTO "AuditLog" ("id", "action", "targetType", "targetId", "metadata", "createdAt") VALUES ($1, 'admin.role.grant_from_server', 'User', $2, $3, now() AT TIME ZONE 'UTC')`,
    [randomUUID(), user.id, JSON.stringify({ before: { role: user.role }, role: "ADMIN" })]);
  return `${email} is now an admin and has been signed out everywhere. Log in again, then choose Admin in the menu.`;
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
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
