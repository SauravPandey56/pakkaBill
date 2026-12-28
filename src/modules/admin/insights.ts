import "server-only";
import { BUSINESS_TIME_ZONE } from "@/config/plans";
import { getDb } from "@/lib/db";
import { bucketsOf, type DateRange } from "@/lib/ranges";

/** Business figures for the admin summary. Every number is counted from the tables, by Indian calendar date. */
export async function getAdminInsights(range: DateRange) {
  const db = await getDb();
  const { from, to, previous } = range;
  const format = range.grain === "day" ? "YYYY-MM-DD" : "YYYY-MM";
  const [joined, payments, [people], [before]] = await Promise.all([
    db.$queryRaw<{ key: string; count: number }[]>`
      SELECT to_char("day", ${format}) AS "key", COUNT(*)::int AS "count"
      FROM (SELECT ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${BUSINESS_TIME_ZONE})::date AS "day" FROM "User") AS "joined"
      WHERE "day" BETWEEN ${from}::date AND ${to}::date GROUP BY 1`,
    // A payment refunded in full changes status, so it leaves these sums by itself. Part refunds are taken off.
    db.$queryRaw<{ key: string; revenue: string; captured: number; failed: number }[]>`
      SELECT to_char("day", ${format}) AS "key", COALESCE(SUM("amountPaise" - "refundedPaise") FILTER (WHERE "status" = 'CAPTURED'), 0)::text AS "revenue",
             COUNT(*) FILTER (WHERE "status" = 'CAPTURED')::int AS "captured", COUNT(*) FILTER (WHERE "status" = 'FAILED')::int AS "failed"
      FROM (SELECT "status", "amountPaise", "refundedPaise", (COALESCE("paidAt", "createdAt") AT TIME ZONE 'UTC' AT TIME ZONE ${BUSINESS_TIME_ZONE})::date AS "day" FROM "Payment" WHERE "currency" = 'INR') AS "made"
      WHERE "day" BETWEEN ${from}::date AND ${to}::date GROUP BY 1`,
    db.$queryRaw<{ everPaid: number; joinedAndPaid: number }[]>`
      SELECT COUNT(*)::int AS "everPaid", COUNT(*) FILTER (WHERE ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${BUSINESS_TIME_ZONE})::date BETWEEN ${from}::date AND ${to}::date)::int AS "joinedAndPaid"
      FROM "User" WHERE EXISTS (SELECT 1 FROM "Subscription" WHERE "Subscription"."userId" = "User"."id" AND "currentPeriodEnd" IS NOT NULL)`,
    db.$queryRaw<{ users: number; revenue: string }[]>`
      SELECT (SELECT COUNT(*)::int FROM "User" WHERE ("createdAt" AT TIME ZONE 'UTC' AT TIME ZONE ${BUSINESS_TIME_ZONE})::date BETWEEN ${previous.from}::date AND ${previous.to}::date) AS "users",
             (SELECT COALESCE(SUM("amountPaise" - "refundedPaise"), 0)::text FROM "Payment" WHERE "status" = 'CAPTURED' AND "currency" = 'INR'
                AND (COALESCE("paidAt", "createdAt") AT TIME ZONE 'UTC' AT TIME ZONE ${BUSINESS_TIME_ZONE})::date BETWEEN ${previous.from}::date AND ${previous.to}::date) AS "revenue"`,
  ]);
  const users = new Map(joined.map((row) => [row.key, row.count]));
  const money = new Map(payments.map((row) => [row.key, row]));
  const series = bucketsOf(range).map((key) => {
    const row = money.get(key);
    return { key, users: users.get(key) ?? 0, revenue: BigInt(row?.revenue ?? 0), captured: row?.captured ?? 0, failed: row?.failed ?? 0 };
  });
  const sum = (field: "users" | "captured" | "failed") => series.reduce((total, row) => total + row[field], 0);
  return {
    series, joined: sum("users"), joinedBefore: before!.users, joinedAndPaid: people!.joinedAndPaid, everPaid: people!.everPaid,
    revenue: series.reduce((total, row) => total + row.revenue, 0n), revenueBefore: BigInt(before!.revenue), captured: sum("captured"), failed: sum("failed"),
  };
}
