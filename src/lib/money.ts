/**
 * Decimal-safe money helpers. Every amount is an integer number of paise held
 * in a BigInt, so no financial value ever passes through a floating-point type.
 */

const DECIMAL = /^(\d+)(?:\.(\d+))?$/;
/** Longer than any amount this app accepts. Trimming zeros from a very long string would tie up the server. */
const MAX_DECIMAL_LENGTH = 40;

/** Parses a non-negative decimal string into an integer scaled by 10^scale. Returns null if invalid. */
export function parseDecimal(input: string, scale: number): bigint | null {
  const value = input.trim();
  const match = value.length <= MAX_DECIMAL_LENGTH && DECIMAL.exec(value);
  if (!match) return null;
  const fraction = (match[2] ?? "").replace(/0+$/, "");
  if (fraction.length > scale) return null;
  return BigInt(match[1] + fraction.padEnd(scale, "0"));
}

/** Integer division rounded half away from zero (the usual commercial rounding). */
export function divRound(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) throw new RangeError("denominator must be positive");
  const negative = numerator < 0n;
  const magnitude = negative ? -numerator : numerator;
  const rounded = (magnitude * 2n + denominator) / (denominator * 2n);
  return negative ? -rounded : rounded;
}

/** Formats a scaled integer as a plain decimal string, e.g. 123450n at scale 2 is "1234.50". */
export function formatScaled(value: bigint, scale: number): string {
  const negative = value < 0n;
  const digits = (negative ? -value : value).toString().padStart(scale + 1, "0");
  const whole = digits.slice(0, digits.length - scale);
  const fraction = scale > 0 ? `.${digits.slice(-scale)}` : "";
  return `${negative ? "-" : ""}${whole}${fraction}`;
}

export const paiseToDecimal = (paise: bigint): string => formatScaled(paise, 2);

/** Groups digits the Indian way: 12345678 becomes 1,23,45,678. */
export function groupIndian(whole: string): string {
  if (whole.length <= 3) return whole;
  const head = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${head},${whole.slice(-3)}`;
}

/** "₹1,23,456.00". Accepts paise, or a decimal string such as a Prisma Decimal rendered with toString(). */
export function formatINR(value: bigint | string, options: { symbol?: boolean; trimPaise?: boolean } = {}): string {
  const { symbol = true, trimPaise = false } = options;
  let paise: bigint;
  if (typeof value === "bigint") {
    paise = value;
  } else {
    const negative = value.startsWith("-");
    const parsed = parseDecimal(negative ? value.slice(1) : value, 2);
    if (parsed === null) throw new RangeError(`Not a money value: ${value}`);
    paise = negative ? -parsed : parsed;
  }
  const [whole = "0", fraction = "00"] = paiseToDecimal(paise < 0n ? -paise : paise).split(".");
  const tail = trimPaise && fraction === "00" ? "" : `.${fraction}`;
  return `${paise < 0n ? "-" : ""}${symbol ? "₹" : ""}${groupIndian(whole)}${tail}`;
}

/** Drops trailing zeros from a decimal string: "18.00" becomes "18", "2.50" becomes "2.5". */
export function trimDecimal(value: string): string {
  return value.includes(".") ? value.replace(/0+$/, "").replace(/\.$/, "") : value;
}

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve",
  "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function wordsBelowThousand(n: number): string {
  const parts: string[] = [];
  if (n >= 100) parts.push(`${ONES[Math.floor(n / 100)]} Hundred`);
  const rest = n % 100;
  if (rest >= 20) parts.push([TENS[Math.floor(rest / 10)], ONES[rest % 10]].filter(Boolean).join(" "));
  else if (rest > 0) parts.push(ONES[rest]!);
  return parts.join(" ");
}

/** Indian-system words for a non-negative integer (thousand, lakh, crore). */
export function integerInWords(value: bigint): string {
  if (value === 0n) return "Zero";
  const parts: string[] = [];
  const crore = value / 10_000_000n;
  let rest = value % 10_000_000n;
  if (crore > 0n) parts.push(`${integerInWords(crore)} Crore`);
  const lakh = Number(rest / 100_000n);
  rest %= 100_000n;
  if (lakh) parts.push(`${wordsBelowThousand(lakh)} Lakh`);
  const thousand = Number(rest / 1_000n);
  if (thousand) parts.push(`${wordsBelowThousand(thousand)} Thousand`);
  const last = Number(rest % 1_000n);
  if (last) parts.push(wordsBelowThousand(last));
  return parts.join(" ");
}

export function amountInWords(paise: bigint): string {
  if (paise < 0n) throw new RangeError("amount must not be negative");
  const rupees = paise / 100n;
  const remainder = paise % 100n;
  const rupeeWords = `${rupees === 1n ? "Rupee" : "Rupees"} ${integerInWords(rupees)}`;
  return remainder === 0n
    ? `${rupeeWords} Only`
    : `${rupeeWords} and ${integerInWords(remainder)} ${remainder === 1n ? "Paisa" : "Paise"} Only`;
}

/** Short rupee label for chart axes: ₹50K, ₹1.5L, ₹2Cr. */
export function shortRupees(rupees: number): string {
  const [size, unit] = rupees >= 1e7 ? [1e7, "Cr"] : rupees >= 1e5 ? [1e5, "L"] : rupees >= 1e3 ? [1e3, "K"] : [1, ""];
  return `₹${Number((rupees / size).toFixed(1))}${unit}`;
}

/** A round number at or above the largest value, for the top of a chart. */
export function chartTop(max: number): number {
  if (max <= 0) return 1000;
  const power = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 5, 6, 8, 10].map((step) => step * power).find((top) => top >= max)!;
}
