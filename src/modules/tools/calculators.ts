import { divRound, parseDecimal } from "@/lib/money";
import { calculateGst, type GstTotals, type SupplyType } from "@/modules/gst/engine";

/** Largest amount any tool accepts: just under ₹1,000 crore. */
const MAX_PAISE = 999_999_999_999n;
/** 100% with two decimals. */
const FULL = 10_000n;

/** A money field in paise. Null when it is blank, negative, too precise or too large. */
export function parseAmount(value: string): bigint | null {
  const paise = parseDecimal(value.replaceAll(",", ""), 2);
  return paise !== null && paise <= MAX_PAISE ? paise : null;
}

/** A percentage scaled by 100, from 0 up to and including `max`. */
export function parsePercent(value: string, max = 100): bigint | null {
  const scaled = parseDecimal(value, 2);
  return scaled !== null && scaled <= BigInt(max) * 100n ? scaled : null;
}

/** One amount through the same engine that totals invoices. */
export function gstOnAmount({ amount, rate, includesGst, supplyType }: { amount: string; rate: string; includesGst: boolean; supplyType: SupplyType }): GstTotals {
  return calculateGst({
    taxMode: "GST", supplyType, pricesIncludeTax: includesGst, roundOff: false,
    lines: [{ quantity: "1", unitPrice: amount.replaceAll(",", ""), discountType: "PERCENT", discountValue: "0", gstRate: rate, treatment: "TAXABLE" }],
  }).totals;
}

export interface MarginResult {
  cost: bigint; price: bigint; profit: bigint;
  /** Percentages scaled by 100. Null where the base is zero. */
  margin: bigint | null; markup: bigint | null;
}

export function marginOf(cost: bigint, price: bigint): MarginResult {
  const profit = price - cost;
  return {
    cost, price, profit,
    margin: price > 0n ? divRound(profit * FULL, price) : null,
    markup: cost > 0n ? divRound(profit * FULL, cost) : null,
  };
}

/** Margin is a share of the price, so 100% would need an endless price. */
export function priceForMargin(cost: bigint, margin: bigint): MarginResult {
  if (margin < 0n || margin >= FULL) throw new RangeError("margin must be below 100%");
  return marginOf(cost, divRound(cost * FULL, FULL - margin));
}

export const priceForMarkup = (cost: bigint, markup: bigint): MarginResult => marginOf(cost, cost + divRound(cost * markup, FULL));

export interface DiscountResult { price: bigint; final: bigint; saved: bigint; /** Scaled by 100. */ percent: bigint | null }

const discountResult = (price: bigint, final: bigint): DiscountResult =>
  ({ price, final, saved: price - final, percent: price > 0n ? divRound((price - final) * FULL, price) : null });

/** Discounts taken one after the other, each on what is left. */
export const applyDiscounts = (price: bigint, percents: bigint[]): DiscountResult =>
  discountResult(price, percents.reduce((left, percent) => left - divRound(left * percent, FULL), price));

export function discountBetween(price: bigint, final: bigint): DiscountResult {
  if (final > price) throw new RangeError("the sale price is above the original price");
  return discountResult(price, final);
}
