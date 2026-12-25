/** Suggests the number after `previous`: "INV-0041" gives "INV-0042". Null if it does not end in digits. */
export function nextNumber(previous: string): string | null {
  const match = /^(.*?)(\d+)$/.exec(previous);
  if (!match) return null;
  const next = String(BigInt(match[2]!) + 1n).padStart(match[2]!.length, "0");
  const candidate = `${match[1]}${next}`;
  return candidate.length <= 16 ? candidate : null;
}

export const isIssued = (status: string) => status === "ISSUED" || status === "PAID";

/** Whether this would issue an invoice under another number than last time. A change of case is not another number. */
export const issuesNewNumber = (issuedNumber: string | null, next: { number: string; status: string }) =>
  issuedNumber !== null && isIssued(next.status) && next.number.trim().toLowerCase() !== issuedNumber.toLowerCase();

export interface NumberPattern {
  prefix: string;
  /** "NONE", "2026-27" style, "2627" style, or the calendar year and month. */
  period: "NONE" | "FY_LONG" | "FY_SHORT" | "YEAR_MONTH";
  separator: "-" | "/" | "";
  start: number;
  digits: number;
}

/** Builds a run of invoice numbers. The caller checks the 16-character limit. */
export function numberSeries(pattern: NumberPattern, isoDate: string, financialYear: string, count: number): string[] {
  const period = {
    NONE: "",
    FY_LONG: financialYear,
    FY_SHORT: financialYear.slice(2).replace("-", ""),
    YEAR_MONTH: isoDate.slice(0, 7).replace("-", ""),
  }[pattern.period];
  return Array.from({ length: count }, (_, i) =>
    [pattern.prefix, period, String(pattern.start + i).padStart(pattern.digits, "0")].filter(Boolean).join(pattern.separator));
}
