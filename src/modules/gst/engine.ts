import { divRound, parseDecimal } from "@/lib/money";
import { parseRate } from "./rates";

export type TaxMode = "GST" | "NONE";
export type SupplyType = "INTRA" | "INTER";
export type DiscountType = "PERCENT" | "AMOUNT";
export type TaxTreatment = "TAXABLE" | "ZERO_RATED" | "NIL_RATED" | "EXEMPT";

export interface GstLineInput {
  quantity: string;
  unitPrice: string;
  discountType: DiscountType;
  discountValue: string;
  gstRate: string;
  treatment: TaxTreatment;
}

export interface GstDocumentInput {
  taxMode: TaxMode;
  supplyType: SupplyType;
  /** True when unit prices already contain GST. */
  pricesIncludeTax: boolean;
  /** Round the payable total to the nearest rupee. */
  roundOff: boolean;
  lines: GstLineInput[];
}

/** All amounts are paise. */
export interface GstLineResult {
  gross: bigint;
  discount: bigint;
  taxable: bigint;
  cgst: bigint;
  sgst: bigint;
  igst: bigint;
  tax: bigint;
  total: bigint;
  /** Percentage scaled by 100. Zero for anything that is not a taxable supply. */
  rate: bigint;
}

export interface GstTotals {
  subtotal: bigint;
  discount: bigint;
  taxable: bigint;
  cgst: bigint;
  sgst: bigint;
  igst: bigint;
  tax: bigint;
  roundOff: bigint;
  grandTotal: bigint;
}

export interface GstResult {
  lines: GstLineResult[];
  totals: GstTotals;
}

export class GstInputError extends Error {
  constructor(readonly lineIndex: number, readonly field: keyof GstLineInput, message: string) {
    super(message);
    this.name = "GstInputError";
  }
}

/** A percentage scaled by 100 has 10,000 as its "one hundred percent". */
const FULL = 10_000n;

export const supplyTypeFor = (sellerState: string, placeOfSupply: string): SupplyType =>
  sellerState === placeOfSupply ? "INTRA" : "INTER";

/**
 * Rounding policy: the line value, the discount and each tax component are
 * rounded to the paisa, half away from zero, line by line. Document totals are
 * sums of rounded lines, so the printed columns always add up. CGST and SGST
 * are rounded separately at half the rate and are therefore always equal.
 */
function calculateLine(line: GstLineInput, index: number, doc: GstDocumentInput): GstLineResult {
  const quantity = parseDecimal(line.quantity, 3);
  if (quantity === null || quantity <= 0n) throw new GstInputError(index, "quantity", "Enter a quantity above 0");
  const unitPrice = parseDecimal(line.unitPrice, 2);
  if (unitPrice === null) throw new GstInputError(index, "unitPrice", "Enter a price of 0 or more");

  const gross = divRound(quantity * unitPrice, 1_000n);

  let discount: bigint;
  if (line.discountType === "PERCENT") {
    const percent = parseDecimal(line.discountValue, 2);
    if (percent === null || percent > FULL) {
      throw new GstInputError(index, "discountValue", "Enter a discount between 0 and 100%");
    }
    discount = divRound(gross * percent, FULL);
  } else {
    const amount = parseDecimal(line.discountValue, 2);
    if (amount === null || amount > gross) {
      throw new GstInputError(index, "discountValue", "Discount cannot be more than the line value");
    }
    discount = amount;
  }

  const net = gross - discount;
  const parsedRate = parseRate(line.gstRate);
  if (parsedRate === null) throw new GstInputError(index, "gstRate", "Enter a GST rate between 0 and 100%");
  const rate = doc.taxMode === "GST" && line.treatment === "TAXABLE" ? parsedRate : 0n;

  const base = doc.pricesIncludeTax ? FULL + rate : FULL;
  let cgst = 0n;
  let sgst = 0n;
  let igst = 0n;
  if (doc.supplyType === "INTRA") {
    cgst = divRound(net * rate, 2n * base);
    sgst = cgst;
  } else {
    igst = divRound(net * rate, base);
  }
  const tax = cgst + sgst + igst;
  const taxable = doc.pricesIncludeTax ? net - tax : net;
  return { gross, discount, taxable, cgst, sgst, igst, tax, total: taxable + tax, rate };
}

export function calculateGst(doc: GstDocumentInput): GstResult {
  const lines = doc.lines.map((line, index) => calculateLine(line, index, doc));
  const sum = (key: Exclude<keyof GstLineResult, "rate">) => lines.reduce((acc, line) => acc + line[key], 0n);
  const exact = sum("total");
  const grandTotal = doc.roundOff ? divRound(exact, 100n) * 100n : exact;
  return {
    lines,
    totals: {
      subtotal: sum("gross"),
      discount: sum("discount"),
      taxable: sum("taxable"),
      cgst: sum("cgst"),
      sgst: sum("sgst"),
      igst: sum("igst"),
      tax: sum("tax"),
      roundOff: grandTotal - exact,
      grandTotal,
    },
  };
}
