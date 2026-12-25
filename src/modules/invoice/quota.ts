import "server-only";
import { usagePeriod } from "@/lib/dates";
import type { Db, Tx } from "@/lib/db";
import { AppError } from "@/lib/errors";

/**
 * Takes one invoice from this month's allowance. Must run in the same
 * transaction as the save, so a failed save gives the slot back.
 *
 * The conditional upsert locks the usage row. Concurrent requests queue on it
 * and each one re-checks the limit, so the limit cannot be overshot.
 */
export async function consumeInvoiceQuota(tx: Tx, userId: string, limit: number | null, now: Date = new Date(), issuedNumber?: string | null): Promise<void> {
  const period = usagePeriod(now);
  const rows = await tx.$queryRaw<{ count: number }[]>`
    INSERT INTO "InvoiceUsage" ("userId", "period", "count", "updatedAt")
    VALUES (${userId}, ${period}, 1, (now() AT TIME ZONE 'UTC'))
    ON CONFLICT ("userId", "period") DO UPDATE
      SET "count" = "InvoiceUsage"."count" + 1, "updatedAt" = (now() AT TIME ZONE 'UTC')
      WHERE ${limit}::int IS NULL OR "InvoiceUsage"."count" < ${limit}::int
    RETURNING "count"`;
  if (rows.length === 0 && issuedNumber) {
    throw new AppError(403, "QUOTA_EXCEEDED",
      `A new number counts as a new invoice, and you have used all ${limit} free ones for this month. Go back to ${issuedNumber}, upgrade, or wait for the 1st.`,
      { number: `Go back to ${issuedNumber}, or upgrade` });
  }
  if (rows.length === 0) {
    throw new AppError(403, "QUOTA_EXCEEDED",
      `You have used all ${limit} free invoices for this month. Upgrade for unlimited invoices, or wait for the 1st.`);
  }
}

export async function getUsage(db: Db, userId: string, now: Date = new Date()): Promise<number> {
  const row = await db.invoiceUsage.findUnique({ where: { userId_period: { userId, period: usagePeriod(now) } } });
  return row?.count ?? 0;
}
