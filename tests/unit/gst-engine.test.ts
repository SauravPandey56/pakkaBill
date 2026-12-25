import { describe, expect, it } from "vitest";
import { calculateGst, GstInputError, supplyTypeFor, type GstDocumentInput, type GstLineInput } from "@/modules/gst/engine";

const line = (overrides: Partial<GstLineInput> = {}): GstLineInput => ({
  quantity: "1", unitPrice: "1000", discountType: "PERCENT", discountValue: "0", gstRate: "18", treatment: "TAXABLE", ...overrides,
});
const calc = (lines: GstLineInput[], doc: Partial<GstDocumentInput> = {}) =>
  calculateGst({ taxMode: "GST", supplyType: "INTRA", pricesIncludeTax: false, roundOff: false, lines, ...doc });

describe("tax split", () => {
  it("splits an intra-state supply into equal CGST and SGST", () => {
    expect(calc([line()]).totals).toMatchObject({ taxable: 100_000n, cgst: 9_000n, sgst: 9_000n, igst: 0n, tax: 18_000n, grandTotal: 118_000n });
  });
  it("charges IGST on an inter-state supply", () => {
    expect(calc([line()], { supplyType: "INTER" }).totals).toMatchObject({ cgst: 0n, sgst: 0n, igst: 18_000n, grandTotal: 118_000n });
  });
  it("derives the supply type from the two states", () => {
    expect(supplyTypeFor("27", "27")).toBe("INTRA");
    expect(supplyTypeFor("27", "29")).toBe("INTER");
    expect(supplyTypeFor("27", "96")).toBe("INTER");
  });
  it.each([["0", 0n], ["5", 5_000n], ["12", 12_000n], ["18", 18_000n], ["28", 28_000n], ["40", 40_000n], ["0.25", 250n], ["3", 3_000n], ["100", 100_000n]])("applies a %s%% rate", (gstRate, tax) => {
    expect(calc([line({ gstRate })]).totals.tax).toBe(tax);
    expect(calc([line({ gstRate })], { supplyType: "INTER" }).totals.tax).toBe(tax);
  });
});

describe("GST-inclusive prices", () => {
  it("extracts the tax without changing what the customer pays", () => {
    expect(calc([line({ unitPrice: "1180" })], { pricesIncludeTax: true }).totals).toMatchObject({ taxable: 100_000n, cgst: 9_000n, sgst: 9_000n, grandTotal: 118_000n });
  });
  it("keeps the total exact when the price does not divide evenly", () => {
    const { totals } = calc([line({ unitPrice: "999.99", gstRate: "12" })], { pricesIncludeTax: true });
    expect(totals.grandTotal).toBe(99_999n);
    expect(totals.cgst).toBe(totals.sgst);
    expect(totals.taxable + totals.tax).toBe(99_999n);
  });
  it("takes the discount off the inclusive price", () => {
    expect(calc([line({ unitPrice: "1180", discountValue: "50" })], { pricesIncludeTax: true }).totals).toMatchObject({ discount: 59_000n, taxable: 50_000n, tax: 9_000n });
  });
});

describe("discounts", () => {
  it("applies a percentage before tax", () => {
    expect(calc([line({ discountValue: "12.5" })]).totals).toMatchObject({ subtotal: 100_000n, discount: 12_500n, taxable: 87_500n, tax: 15_750n });
  });
  it("applies a fixed amount before tax", () => {
    expect(calc([line({ discountType: "AMOUNT", discountValue: "100.50" })]).totals).toMatchObject({ discount: 10_050n, taxable: 89_950n });
  });
  it("allows a 100% discount", () => expect(calc([line({ discountValue: "100" })]).totals.grandTotal).toBe(0n));
  it.each([["PERCENT", "100.01"], ["AMOUNT", "1000.01"]] as const)("rejects a %s discount of %s", (discountType, discountValue) => {
    expect(() => calc([line({ discountType, discountValue })])).toThrow(GstInputError);
  });
});

describe("rounding", () => {
  it("rounds half a paisa away from zero", () => {
    // 0.333 x 1.50 = 0.4995, which is 0.50
    expect(calc([line({ quantity: "0.333", unitPrice: "1.50", gstRate: "0" })]).totals.taxable).toBe(50n);
  });
  it("rounds CGST and SGST separately", () => {
    // 9% of 0.05 is 0.0045, so each half is 0.00
    expect(calc([line({ unitPrice: "0.05" })]).totals.tax).toBe(0n);
    // 9% of 0.06 is 0.0054, so each half is 0.01
    expect(calc([line({ unitPrice: "0.06" })]).totals.tax).toBe(2n);
  });
  it("rounds the payable total to the nearest rupee and reports the difference", () => {
    expect(calc([line({ unitPrice: "100.40", gstRate: "0" })], { roundOff: true }).totals).toMatchObject({ grandTotal: 10_000n, roundOff: -40n });
    expect(calc([line({ unitPrice: "100.50", gstRate: "0" })], { roundOff: true }).totals).toMatchObject({ grandTotal: 10_100n, roundOff: 50n });
  });
  it("does not drift where binary floats do", () => {
    // 1.005 x 100 is 100.49999999999999 in floating point
    expect(calc([line({ quantity: "1.005", unitPrice: "100", gstRate: "0" })]).totals.taxable).toBe(10_050n);
  });
});

describe("classification", () => {
  it.each(["ZERO_RATED", "NIL_RATED", "EXEMPT"] as const)("charges no tax on a %s line, whatever rate is sent", (treatment) => {
    expect(calc([line({ treatment, gstRate: "28" })])).toMatchObject({ totals: { taxable: 100_000n, tax: 0n }, lines: [{ rate: 0n }] });
  });
  it("charges no tax when GST is off", () => {
    expect(calc([line()], { taxMode: "NONE" }).totals).toMatchObject({ tax: 0n, grandTotal: 100_000n });
  });
  it("mixes rates and classifications in one document", () => {
    const { totals } = calc([line({ gstRate: "5" }), line({ gstRate: "18" }), line({ treatment: "EXEMPT" })]);
    expect(totals).toMatchObject({ taxable: 300_000n, tax: 23_000n, grandTotal: 323_000n });
  });
});

describe("invalid input", () => {
  it.each([
    ["quantity", "0"], ["quantity", "-1"], ["quantity", ""], ["quantity", "1.2345"], ["unitPrice", "-5"], ["unitPrice", "1.999"], ["unitPrice", "x"], ["gstRate", "101"], ["gstRate", "-1"], ["gstRate", "1.234"],
  ] as const)("rejects %s = %j and names the field", (field, value) => {
    try {
      calc([line(), line({ [field]: value })]);
      expect.unreachable();
    } catch (error) {
      expect(error).toMatchObject({ name: "GstInputError", lineIndex: 1, field });
    }
  });
});

describe("invariants over 5,000 generated invoices", () => {
  it("always adds up", () => {
    let seed = 20261225;
    const random = (max: number) => {
      seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
      return seed % max;
    };
    const decimals = (whole: number, scale: number) => `${random(whole)}.${String(random(10 ** scale)).padStart(scale, "0")}`;
    for (let i = 0; i < 5_000; i++) {
      const doc: GstDocumentInput = {
        taxMode: "GST", supplyType: random(2) ? "INTRA" : "INTER", pricesIncludeTax: Boolean(random(2)), roundOff: Boolean(random(2)),
        lines: Array.from({ length: 1 + random(6) }, () => line({
          quantity: `${1 + random(500)}.${String(random(1000)).padStart(3, "0")}`, unitPrice: decimals(100_000, 2),
          discountValue: decimals(100, 2), gstRate: ["0", "0.25", "3", "5", "12", "18", "28", "40"][random(8)]!,
        })),
      };
      const { lines, totals } = calculateGst(doc);
      for (const l of lines) {
        expect(l.taxable + l.tax).toBe(l.total);
        expect(l.cgst).toBe(l.sgst);
        expect(l.taxable >= 0n && l.tax >= 0n).toBe(true);
        if (doc.pricesIncludeTax) expect(l.total).toBe(l.gross - l.discount);
        // The stored tax is within one paisa per component of the exact value.
        const off = l.tax * 10_000n - l.taxable * l.rate;
        expect(off < 20_000n && off > -20_000n).toBe(true);
      }
      expect(totals.taxable + totals.tax + totals.roundOff).toBe(totals.grandTotal);
      expect(totals.cgst + totals.sgst + totals.igst).toBe(totals.tax);
      if (doc.roundOff) expect(totals.grandTotal % 100n).toBe(0n);
    }
  });
});
