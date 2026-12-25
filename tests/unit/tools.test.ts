import { describe, expect, it } from "vitest";
import { chartTop, shortRupees } from "@/lib/money";
import { contentSecurityPolicy } from "@/lib/csp";
import { analyticsPath } from "@/modules/analytics/events";
import { previewDocument } from "@/modules/documents/preview";
import { SAMPLE_INVOICE } from "@/modules/documents/sample";
import { applyDiscounts, discountBetween, gstOnAmount, marginOf, parseAmount, parsePercent, priceForMargin, priceForMarkup } from "@/modules/tools/calculators";

describe("tool inputs", () => {
  it("accepts plain and grouped amounts", () => {
    expect(parseAmount("1500.5")).toBe(150050n);
    expect(parseAmount("1,23,456")).toBe(12345600n);
  });
  it.each(["", "-5", "abc", "1.234", "1e5", "10000000000"])("refuses %j as an amount", (value) => expect(parseAmount(value)).toBeNull());
  it("keeps percentages inside their limit", () => {
    expect(parsePercent("100")).toBe(10000n);
    expect(parsePercent("100.01")).toBeNull();
    expect(parsePercent("250", 1000)).toBe(25000n);
  });
});

describe("GST calculator", () => {
  it("adds GST and splits it within a state", () => {
    expect(gstOnAmount({ amount: "10000", rate: "18", includesGst: false, supplyType: "INTRA" })).toMatchObject({ taxable: 1000000n, cgst: 90000n, sgst: 90000n, igst: 0n, grandTotal: 1180000n });
  });
  it("takes GST out of an inclusive price without changing the price", () => {
    const totals = gstOnAmount({ amount: "999", rate: "18", includesGst: true, supplyType: "INTER" });
    expect(totals).toMatchObject({ taxable: 84661n, igst: 15239n, grandTotal: 99900n });
  });
});

describe("profit margin", () => {
  it("tells margin from markup", () => expect(marginOf(80000n, 100000n)).toMatchObject({ profit: 20000n, margin: 2000n, markup: 2500n }));
  it("finds the price for a margin and for a markup", () => {
    expect(priceForMargin(100000n, 3000n).price).toBe(142857n);
    expect(priceForMarkup(100000n, 3000n)).toMatchObject({ price: 130000n, margin: 2308n });
  });
  it("reports a loss as a negative margin", () => expect(marginOf(100000n, 80000n)).toMatchObject({ profit: -20000n, margin: -2500n, markup: -2000n }));
  it("has no percentage when the base is zero", () => expect(marginOf(0n, 0n)).toMatchObject({ margin: null, markup: null }));
  it("refuses a margin of 100%", () => expect(() => priceForMargin(100n, 10000n)).toThrow(RangeError));
});

describe("discounts", () => {
  it("takes the second discount from what is left", () => expect(applyDiscounts(100000n, [2000n, 1000n])).toEqual({ price: 100000n, final: 72000n, saved: 28000n, percent: 2800n }));
  it("handles nothing off and everything off", () => {
    expect(applyDiscounts(100000n, [0n]).final).toBe(100000n);
    expect(applyDiscounts(100000n, [10000n, 5000n]).final).toBe(0n);
  });
  it("finds the discount between two prices", () => expect(discountBetween(250000n, 199900n).percent).toBe(2004n));
  it("refuses a sale price above the original", () => expect(() => discountBetween(100n, 101n)).toThrow(RangeError));
});

describe("live preview", () => {
  const draft = (item: object) => ({ ...SAMPLE_INVOICE, items: [{ ...SAMPLE_INVOICE.items[0]!, ...item }] });
  it.each([{ unitPrice: "" }, { unitPrice: "12." }, { quantity: "" }, { quantity: "0" }, { gstRate: "" }, { gstRate: "500" }, { discountValue: "abc" }, { discountType: "AMOUNT" as const, discountValue: "99999999" }])(
    "keeps drawing while %j is being typed", (item) => expect(previewDocument("INVOICE", draft(item)).view.rows).toHaveLength(1));
  it("leaves out a state that is not chosen yet", () => {
    const { view } = previewDocument("INVOICE", { ...SAMPLE_INVOICE, placeOfSupply: "", seller: { ...SAMPLE_INVOICE.seller, stateCode: "" } });
    expect(view.meta.map((row) => row.label)).not.toContain("Place of supply");
  });
});

describe("page policies", () => {
  it("uses a nonce behind sign-in and never both a nonce and unsafe-inline", () => {
    const csp = contentSecurityPolicy({ nonce: "abc", https: true, dev: false });
    const scripts = csp.split("; ").find((rule) => rule.startsWith("script-src"));
    expect(scripts).toContain("'nonce-abc'");
    expect(scripts).not.toMatch(/unsafe-(inline|eval)/);
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("upgrade-insecure-requests");
  });
  it("frames a PDF made on the page, but never runs a script from one", () => {
    const rules = contentSecurityPolicy({ https: true, dev: false }).split("; ");
    expect(rules.find((rule) => rule.startsWith("frame-src"))).toContain("blob:");
    expect(rules.find((rule) => rule.startsWith("script-src"))).not.toContain("blob:");
  });
  it("strips invoice ids and the admin address from analytics addresses", () => {
    for (const path of ["/admin/a-secret-route-segment", "/admin/a-secret-route-segment/users"]) expect(analyticsPath(path)).toBe("/admin");
    expect(analyticsPath("/dashboard/invoices/ck12abc")).toBe("/dashboard/invoices/id");
    expect(analyticsPath("/dashboard/invoices/new")).toBe("/dashboard/invoices/new");
    expect(analyticsPath("/pricing")).toBe("/pricing");
  });
});

describe("chart scale", () => {
  it.each([[0, 1000], [61301, 80000], [81000, 100000], [5200, 6000], [40000, 40000], [410000, 500000], [2100, 4000]])("puts %d under %d", (max, top) => expect(chartTop(max)).toBe(top));
  it.each([[0, "₹0"], [500, "₹500"], [50000, "₹50K"], [150000, "₹1.5L"], [20000000, "₹2Cr"]])("labels %d as %s", (value, label) => expect(shortRupees(value)).toBe(label));
});
