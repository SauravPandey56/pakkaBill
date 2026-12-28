import "server-only";
import { BUSINESS_TIME_ZONE } from "@/config/plans";
import { todayInIndia } from "@/lib/dates";
import { getDb } from "@/lib/db";
import { parseDecimal } from "@/lib/money";
import { bucketsOf, type DateRange } from "@/lib/ranges";

/**
 * Figures for the dashboard, added up by the database for one owner. Drafts and
 * cancelled invoices never count as sales. An amount belongs to the day the
 * invoice is dated; a collection belongs to the day it was marked paid.
 */

const paise = (value: string | null) => parseDecimal(value ?? "0", 2)!;
export interface Amount { total: bigint; count: number }
type Sums = Record<"total" | "taxable" | "cgst" | "sgst" | "igst" | "paid" | "overdue" | "waiting", string | null> & Record<"count" | "paidCount" | "overdueCount" | "waitingCount" | "drafts" | "cancelled", number>;

/** What is owed today, whatever the chosen dates. An old unpaid bill must never drop out of sight. */
export async function getOutstanding(userId: string, now: Date = new Date()): Promise<{ upcoming: Amount; overdue: Amount }> {
  const db = await getDb();
  const [row] = await db.$queryRaw<{ upcoming: string | null; upcomingCount: number; overdue: string | null; overdueCount: number }[]>`
    SELECT SUM("grandTotal") FILTER (WHERE NOT late)::text AS "upcoming", COUNT(*) FILTER (WHERE NOT late)::int AS "upcomingCount",
           SUM("grandTotal") FILTER (WHERE late)::text AS "overdue", COUNT(*) FILTER (WHERE late)::int AS "overdueCount"
    FROM (SELECT "grandTotal", COALESCE("dueDate" < ${todayInIndia(now)}::date, false) AS late FROM "Invoice" WHERE "userId" = ${userId} AND "status" = 'ISSUED') AS "open"`;
  return { upcoming: { total: paise(row!.upcoming), count: row!.upcomingCount }, overdue: { total: paise(row!.overdue), count: row!.overdueCount } };
}

export async function getInsights(userId: string, range: DateRange, now: Date = new Date()) {
  const db = await getDb();
  const { from, to, previous } = range;
  const format = range.grain === "day" ? "YYYY-MM-DD" : "YYYY-MM";
  const [[sums], [before], invoiced, collected, [collectedBefore], [undated], customers] = await Promise.all([
    db.$queryRaw<Sums[]>`
      SELECT SUM("grandTotal") FILTER (WHERE billed)::text AS "total", COUNT(*) FILTER (WHERE billed)::int AS "count",
             SUM("taxableTotal") FILTER (WHERE billed)::text AS "taxable", SUM("cgstTotal") FILTER (WHERE billed)::text AS "cgst",
             SUM("sgstTotal") FILTER (WHERE billed)::text AS "sgst", SUM("igstTotal") FILTER (WHERE billed)::text AS "igst",
             SUM("grandTotal") FILTER (WHERE "status" = 'PAID')::text AS "paid", COUNT(*) FILTER (WHERE "status" = 'PAID')::int AS "paidCount",
             SUM("grandTotal") FILTER (WHERE late)::text AS "overdue", COUNT(*) FILTER (WHERE late)::int AS "overdueCount",
             SUM("grandTotal") FILTER (WHERE "status" = 'ISSUED' AND NOT late)::text AS "waiting", COUNT(*) FILTER (WHERE "status" = 'ISSUED' AND NOT late)::int AS "waitingCount",
             COUNT(*) FILTER (WHERE "status" = 'DRAFT')::int AS "drafts", COUNT(*) FILTER (WHERE "status" = 'CANCELLED')::int AS "cancelled"
      FROM (
        SELECT *, "status" IN ('ISSUED', 'PAID') AS billed, "status" = 'ISSUED' AND COALESCE("dueDate" < ${todayInIndia(now)}::date, false) AS late
        FROM "Invoice" WHERE "userId" = ${userId} AND "issueDate" BETWEEN ${from}::date AND ${to}::date
      ) AS "chosen"`,
    db.$queryRaw<{ total: string | null; count: number }[]>`
      SELECT SUM("grandTotal")::text AS "total", COUNT(*)::int AS "count" FROM "Invoice"
      WHERE "userId" = ${userId} AND "status" IN ('ISSUED', 'PAID') AND "issueDate" BETWEEN ${previous.from}::date AND ${previous.to}::date`,
    db.$queryRaw<{ key: string; total: string; count: number }[]>`
      SELECT to_char("issueDate", ${format}) AS "key", SUM("grandTotal")::text AS "total", COUNT(*)::int AS "count" FROM "Invoice"
      WHERE "userId" = ${userId} AND "status" IN ('ISSUED', 'PAID') AND "issueDate" BETWEEN ${from}::date AND ${to}::date GROUP BY 1`,
    db.$queryRaw<{ key: string; total: string }[]>`
      SELECT to_char("day", ${format}) AS "key", SUM("grandTotal")::text AS "total"
      FROM (SELECT "grandTotal", ("paidAt" AT TIME ZONE 'UTC' AT TIME ZONE ${BUSINESS_TIME_ZONE})::date AS "day" FROM "Invoice" WHERE "userId" = ${userId} AND "status" = 'PAID') AS "paid"
      WHERE "day" BETWEEN ${from}::date AND ${to}::date GROUP BY 1`,
    db.$queryRaw<{ total: string | null }[]>`
      SELECT SUM("grandTotal")::text AS "total" FROM "Invoice" WHERE "userId" = ${userId} AND "status" = 'PAID'
        AND ("paidAt" AT TIME ZONE 'UTC' AT TIME ZONE ${BUSINESS_TIME_ZONE})::date BETWEEN ${previous.from}::date AND ${previous.to}::date`,
    // Marked paid before the date was recorded, so they cannot be placed on the chart.
    db.$queryRaw<{ total: string | null; count: number }[]>`
      SELECT SUM("grandTotal")::text AS "total", COUNT(*)::int AS "count" FROM "Invoice"
      WHERE "userId" = ${userId} AND "status" = 'PAID' AND "paidAt" IS NULL AND "issueDate" BETWEEN ${from}::date AND ${to}::date`,
    db.$queryRaw<{ name: string; total: string; count: number; due: string | null }[]>`
      SELECT "customerName" AS "name", SUM("grandTotal")::text AS "total", COUNT(*)::int AS "count", (SUM("grandTotal") FILTER (WHERE "status" = 'ISSUED'))::text AS "due"
      FROM "Invoice" WHERE "userId" = ${userId} AND "status" IN ('ISSUED', 'PAID') AND "issueDate" BETWEEN ${from}::date AND ${to}::date
      GROUP BY 1 ORDER BY SUM("grandTotal") DESC, 1 LIMIT 5`,
  ]);
  const byKey = new Map(invoiced.map((row) => [row.key, row]));
  const paidByKey = new Map(collected.map((row) => [row.key, paise(row.total)]));
  const amount = (total: string | null, count: number): Amount => ({ total: paise(total), count });
  return {
    billed: amount(sums!.total, sums!.count), billedBefore: amount(before!.total, before!.count),
    collected: collected.reduce((sum, row) => sum + paise(row.total), 0n), collectedBefore: paise(collectedBefore!.total),
    undated: amount(undated!.total, undated!.count),
    paid: amount(sums!.paid, sums!.paidCount), waiting: amount(sums!.waiting, sums!.waitingCount), overdue: amount(sums!.overdue, sums!.overdueCount),
    drafts: sums!.drafts, cancelled: sums!.cancelled,
    gst: { taxable: paise(sums!.taxable), cgst: paise(sums!.cgst), sgst: paise(sums!.sgst), igst: paise(sums!.igst) },
    series: bucketsOf(range).map((key) => ({ key, invoiced: paise(byKey.get(key)?.total ?? null), count: byKey.get(key)?.count ?? 0, collected: paidByKey.get(key) ?? 0n })),
    customers: customers.map((row) => ({ name: row.name, total: paise(row.total), count: row.count, due: paise(row.due) })),
  };
}
export type Insights = Awaited<ReturnType<typeof getInsights>>;
