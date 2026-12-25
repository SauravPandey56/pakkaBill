import { parseDecimal } from "@/lib/money";

/**
 * Rates offered in the editor and calculators. 12% and 28% were withdrawn for
 * most supplies on 22 September 2025 but remain for older documents and
 * corrections. Any other rate can be typed in as a custom rate.
 */
export const GST_RATES = [
  { value: "0", label: "0%" },
  { value: "5", label: "5%" },
  { value: "12", label: "12% (before 22 Sep 2025)" },
  { value: "18", label: "18%" },
  { value: "28", label: "28% (before 22 Sep 2025)" },
  { value: "40", label: "40%" },
] as const;

export const MAX_GST_RATE = 100;

/** A percentage with at most two decimals, scaled by 100 (18% is 1800n). Null if out of range. */
export function parseRate(value: string): bigint | null {
  const scaled = parseDecimal(value, 2);
  return scaled !== null && scaled <= BigInt(MAX_GST_RATE * 100) ? scaled : null;
}
