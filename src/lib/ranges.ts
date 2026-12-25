import { addDays, financialYear, formatIsoDate, isIsoDate } from "./dates";

/** The date ranges offered on both dashboards. All dates are Indian calendar dates, and both ends are included. */
export const RANGE_LABELS = {
  month: "This month", "last-month": "Last month", quarter: "This quarter", year: "This financial year", "12-months": "Last 12 months",
} as const;
export type RangeKey = keyof typeof RANGE_LABELS;

export interface DateRange {
  key: RangeKey | "custom";
  from: string;
  to: string;
  days: number;
  /** The same number of days just before, to compare with. */
  previous: { from: string; to: string };
  /** Short ranges are charted by day, longer ones by month. */
  grain: "day" | "month";
}

const MAX_DAYS = 5 * 366;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
/** The first of the month, some months before or after the given date. */
function monthStart(iso: string, shift = 0): string {
  const date = new Date(`${iso.slice(0, 7)}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + shift);
  return date.toISOString().slice(0, 10);
}

function build(key: DateRange["key"], from: string, to: string): DateRange {
  const days = daysBetween(from, to);
  return { key, from, to, days, previous: { from: addDays(from, -days), to: addDays(from, -1) }, grain: days <= 62 ? "day" : "month" };
}

/** Reads a range from an address. Anything unknown, reversed or too long becomes the last 12 months. */
export function readRange(query: { range?: unknown; from?: unknown; to?: unknown }, today: string): DateRange {
  const { from, to } = query;
  if (query.range === "custom" && typeof from === "string" && typeof to === "string" && isIsoDate(from) && isIsoDate(to) && from <= to && daysBetween(from, to) <= MAX_DAYS) {
    return build("custom", from, to);
  }
  if (query.range === "month") return build("month", monthStart(today), today);
  if (query.range === "last-month") return build("last-month", monthStart(today, -1), addDays(monthStart(today), -1));
  if (query.range === "quarter") return build("quarter", monthStart(today, -((Number(today.slice(5, 7)) - 1) % 3)), today);
  if (query.range === "year") return build("year", `${financialYear(today).slice(0, 4)}-04-01`, today);
  return build("12-months", monthStart(today, -11), today);
}

/** Every day or month in the range, so that a quiet one shows as zero and not as a gap. */
export function bucketsOf({ from, to, grain }: DateRange): string[] {
  const keys: string[] = [];
  if (grain === "day") for (let day = from; day <= to; day = addDays(day, 1)) keys.push(day);
  else for (let month = monthStart(from); month <= to; month = monthStart(month, 1)) keys.push(month.slice(0, 7));
  return keys;
}

/** "2026-12-05" becomes "5 Dec 2026" or "5 Dec"; "2026-12" becomes "Dec 2026" or "Dec". */
export function bucketLabel(key: string, style: "long" | "short"): string {
  const parts = formatIsoDate(key.length === 7 ? `${key}-01` : key).split(" ");
  return (key.length === 7 ? parts.slice(1) : parts).slice(0, style === "long" ? 3 : key.length === 7 ? 1 : 2).join(" ");
}

/** The change from one amount to another in whole percent. Null when there is nothing to compare with. */
export const changePercent = (now: bigint | number, before: bigint | number): number | null =>
  (Number(before) === 0 ? null : Math.round(((Number(now) - Number(before)) / Number(before)) * 100));
