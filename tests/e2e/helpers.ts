import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { expect, type BrowserContext, type Page } from "@playwright/test";
import pg from "pg";
import { invoiceBody } from "../setup/fixtures";
import { APP_URL, DATABASE_URL } from "./environment";

async function query<Row extends pg.QueryResultRow>(sql: string, values: unknown[] = []): Promise<Row[]> {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    return (await client.query<Row>(sql, values)).rows;
  } finally {
    await client.end();
  }
}
export { query };

/** Puts a signed-in account in the database, for journeys that are not about signing up. */
export async function signIn(context: BrowserContext, { premium = false, admin = false } = {}) {
  const id = randomUUID();
  const email = `${id.slice(0, 13)}@pakka.test`;
  const token = randomBytes(32).toString("base64url");
  await query(`INSERT INTO "User" (id, email, name, role, "emailVerifiedAt", "updatedAt") VALUES ($1, $2, 'Asha Rao', $3, now(), now())`, [id, email, admin ? "ADMIN" : "USER"]);
  await query(`INSERT INTO "Session" (id, "tokenHash", "userId", "expiresAt") VALUES ($1, $2, $3, now() + interval '1 day')`, [randomUUID(), createHash("sha256").update(token).digest("hex"), id]);
  if (premium) {
    await query(`INSERT INTO "Subscription" (id, "userId", "providerSubscriptionId", "providerPlanId", status, "amountPaise", "currentPeriodEnd", "updatedAt")
      VALUES ($1, $2, $3, 'plan_premium', 'ACTIVE', 24900, now() + interval '20 days', now())`, [randomUUID(), id, `sub_${id.replaceAll("-", "")}`]);
  }
  await context.addCookies([{ name: "pb_session", value: token, url: APP_URL }]);
  return { id, email };
}

export async function createInvoice(context: BrowserContext, overrides: Record<string, unknown> = {}): Promise<string> {
  const response = await context.request.post("/api/invoices", { data: invoiceBody(overrides), headers: { origin: APP_URL, "idempotency-key": randomUUID() } });
  expect(response.status(), await response.text()).toBe(201);
  return ((await response.json()) as { id: string }).id;
}

/** Waits for the nth message the app wrote for an address, and reads its code. */
export async function codeFor(email: string, nth = 1): Promise<string> {
  let file: string | undefined;
  await expect.poll(async () => (file = (await readdir(".dev-mail")).filter((name) => name.includes(email)).sort()[nth - 1])).toBeTruthy();
  return /\b\d{6}\b/.exec((JSON.parse(await readFile(`.dev-mail/${file}`, "utf8")) as { text: string }).text)![0];
}

export async function downloadBytes(page: Page, click: () => Promise<void>) {
  const [download] = await Promise.all([page.waitForEvent("download"), click()]);
  return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) };
}

/** Fails the test on any script error or blocked resource, such as a content-security-policy violation. */
export function watchForErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  return errors;
}
