import { BUSINESS_TIME_ZONE } from "@/config/plans";

const istDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: BUSINESS_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
});

/** Today's date in India as YYYY-MM-DD. */
export const todayInIndia = (now: Date = new Date()): string => istDate.format(now);

/** Quota period in India as YYYY-MM. */
export const usagePeriod = (now: Date = new Date()): string => todayInIndia(now).slice(0, 7);

/** Indian financial year (April to March) for a YYYY-MM-DD date, e.g. "2026-27". */
export function financialYear(isoDate: string): string {
  const year = Number(isoDate.slice(0, 4));
  const start = Number(isoDate.slice(5, 7)) >= 4 ? year : year - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

/** True for a real calendar date from 1900 to 2199, written as YYYY-MM-DD. */
export function isIsoDate(value: string): boolean {
  if (!/^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const addDays = (isoDate: string, days: number): string => {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-25" becomes "25 Dec 2026". No time zone is involved. */
export function formatIsoDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-");
  return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`;
}

/** Formats an instant as an Indian calendar date. */
export const formatInstant = (instant: Date): string => formatIsoDate(todayInIndia(instant));

/** Database DATE columns come back as UTC midnight. */
export const dateColumnToIso = (date: Date): string => date.toISOString().slice(0, 10);
