import { afterAll, beforeEach, vi } from "vitest";
import { outbox } from "./mail";

vi.mock("nodemailer", async () => {
  const { mailer } = await import("./mail");
  const createTransport = () => ({ sendMail: (message: (typeof outbox)[number]) => mailer.sendMail(message) });
  return { createTransport, default: { createTransport } };
});

// Runs before any test file is loaded, so the client connects to this worker's own copy.
if (!process.env.DATABASE_URL!.endsWith(`_${process.env.VITEST_POOL_ID}`)) process.env.DATABASE_URL += `_${process.env.VITEST_POOL_ID}`;

beforeEach(async () => {
  outbox.length = 0;
  const { getDb } = await import("@/lib/db");
  const db = await getDb();
  // DELETE, not TRUNCATE: on a handful of rows it avoids a file sync per table.
  // InvoiceTemplate holds migration-seeded reference data and stays.
  await db.$transaction([db.user.deleteMany(), db.authChallenge.deleteMany(), db.webhookEvent.deleteMany(), db.rateLimit.deleteMany(), db.auditLog.deleteMany()]);
});

afterAll(async () => {
  const { disconnectDb } = await import("@/lib/db");
  await disconnectDb();
});
