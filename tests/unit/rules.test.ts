import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { addDays, financialYear, formatIsoDate, isIsoDate, todayInIndia, usagePeriod } from "@/lib/dates";
import { bucketLabel, bucketsOf, changePercent, readRange } from "@/lib/ranges";
import { AUDIT_GROUPS, auditLabel, auditWhere } from "@/modules/admin/audit-labels";
import { cleanRows } from "../setup/rows";
import { gstinFor, invoiceBody, item } from "../setup/fixtures";
import { fieldErrors, invoiceSchema, toolDocumentSchema, gstInput, type LineDocument } from "@/modules/documents/schema";
import { buildDocumentView } from "@/modules/documents/view";
import { readableOn } from "@/modules/documents/templates";
import { calculateGst } from "@/modules/gst/engine";
import { isValidGstin } from "@/modules/gst/gstin";
import { stateTaxLabel } from "@/modules/gst/states";
import { nextNumber, numberSeries } from "@/modules/invoice/numbering";

const errorsFor = (overrides: Record<string, unknown>) => {
  const result = invoiceSchema.safeParse(invoiceBody(overrides));
  return result.success ? {} : fieldErrors(result.error);
};

describe("dashboard date ranges", () => {
  const today = "2026-02-15";
  it.each([
    [{ range: "month" }, "2026-02-01", today, "2026-01-17", "2026-01-31", "day"],
    [{ range: "last-month" }, "2026-01-01", "2026-01-31", "2025-12-01", "2025-12-31", "day"],
    [{ range: "quarter" }, "2026-01-01", today, "2025-11-16", "2025-12-31", "day"],
    // February belongs to the financial year that began the April before.
    [{ range: "year" }, "2025-04-01", today, "2024-05-15", "2025-03-31", "month"],
    [{}, "2025-03-01", today, "2024-03-14", "2025-02-28", "month"],
    [{ range: "custom", from: "2026-01-10", to: "2026-01-10" }, "2026-01-10", "2026-01-10", "2026-01-09", "2026-01-09", "day"],
  ])("%j", (query, from, to, before, beforeEnd, grain) => {
    expect(readRange(query, today)).toMatchObject({ from, to, previous: { from: before, to: beforeEnd }, grain });
  });
  it.each([
    { range: "custom", from: "2026-02-10", to: "2026-02-01" }, { range: "custom", from: "2026-02-30", to: "2026-03-01" }, { range: "custom", from: "1901-01-01", to: "2026-01-01" },
    { range: "custom" }, { range: "__proto__" }, { range: ["month"], from: ["2026-01-01"] },
  ])("falls back to twelve months for %j", (query) => expect(readRange(query, today).key).toBe("12-months"));
  it("leaves no gaps, across a year end and through short months", () => {
    expect(bucketsOf(readRange({}, today))).toEqual(["2025-03", "2025-04", "2025-05", "2025-06", "2025-07", "2025-08", "2025-09", "2025-10", "2025-11", "2025-12", "2026-01", "2026-02"]);
    expect(bucketsOf(readRange({ range: "custom", from: "2026-02-27", to: "2026-03-02" }, today))).toEqual(["2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02"]);
  });
  it("names days and months", () => {
    expect([bucketLabel("2026-12-05", "long"), bucketLabel("2026-12-05", "short"), bucketLabel("2026-12", "long"), bucketLabel("2026-12", "short")]).toEqual(["5 Dec 2026", "5 Dec", "Dec 2026", "Dec"]);
  });
  it.each([[150n, 100n, 50], [50n, 100n, -50], [0n, 100n, -100], [10n, 0n, null], [0n, 0n, null]])("%s after %s is %s%", (now, before, change) => expect(changePercent(now, before)).toBe(change));
});

describe("audit log words", () => {
  it("names a known action and shows an unknown one as it is", () => {
    expect(auditLabel("admin.password.reset_from_server")[0]).toBe("Admin password reset from the server");
    expect(auditLabel("something.new")).toEqual(["something.new", "neutral"]);
  });
  // Every action the code writes must have words, or the log reads as code.
  it("has words for every action written anywhere in the code", () => {
    const files = ["src", "scripts"].flatMap((folder) => readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) => /\.(ts|tsx|mjs)$/.test(name) && !name.includes("generated")).map((name) => join(folder, name)));
    const written = new Set(files.flatMap((file) => [...readFileSync(file, "utf8").matchAll(/action: "([a-z]+\.[a-z_.]+)"/g)].map((match) => match[1]!)));
    expect(written.size).toBeGreaterThan(8);
    expect([...written].filter((action) => auditLabel(action)[0] === action)).toEqual([]);
  });
  it("filters every group", () => {
    for (const group of Object.keys(AUDIT_GROUPS) as (keyof typeof AUDIT_GROUPS)[]) expect(auditWhere(group).OR!.length).toBeGreaterThan(0);
  });
});

describe("dates", () => {
  it("uses India time for the quota month", () => {
    expect(usagePeriod(new Date("2026-12-31T18:29:59Z"))).toBe("2026-12");
    expect(usagePeriod(new Date("2026-12-31T18:30:00Z"))).toBe("2027-01");
    expect(todayInIndia(new Date("2026-06-30T20:00:00Z"))).toBe("2026-07-01");
  });
  it.each([["2026-03-31", "2025-26"], ["2026-04-01", "2026-27"], ["2099-04-01", "2099-00"]])("%s is in FY %s", (date, year) => expect(financialYear(date)).toBe(year));
  it.each([["2026-02-29", false], ["2028-02-29", true], ["2026-13-01", false], ["26-01-01", false], ["2026-1-1", false]])("%s valid: %s", (date, valid) => expect(isIsoDate(date)).toBe(valid));
  it("adds days and formats", () => {
    expect(addDays("2026-12-25", 15)).toBe("2027-01-09");
    expect(formatIsoDate("2026-04-05")).toBe("5 Apr 2026");
  });
});

describe("GSTIN", () => {
  it("accepts numbers with a correct check digit", () => {
    expect(isValidGstin("27AAPFU0939F1ZV")).toBe(true);
    expect(isValidGstin(gstinFor("29"))).toBe(true);
  });
  it.each(["27AAPFU0939F1ZA", "99AAPFU0939F1ZV", "27aapfu0939f1zv", "27AAPFU0939F1Z", "", "96AAPFU0939F1ZV"])("rejects %j", (value) => expect(isValidGstin(value)).toBe(false));
  it("labels UTGST only for union territories without a legislature", () => {
    expect(stateTaxLabel("04")).toBe("UTGST");
    expect(stateTaxLabel("97")).toBe("UTGST");
    expect(stateTaxLabel("07")).toBe("SGST");
  });
});

describe("invoice numbers", () => {
  it.each([["INV-0041", "INV-0042"], ["INV-0999", "INV-1000"], ["2026/9", "2026/10"], ["ABC", null], ["A".repeat(14) + "99", null]])("%s is followed by %s", (previous, next) => expect(nextNumber(previous)).toBe(next));
  it("builds a series", () => {
    expect(numberSeries({ prefix: "PB", period: "FY_SHORT", separator: "/", start: 9, digits: 3 }, "2026-12-25", "2026-27", 2)).toEqual(["PB/2627/009", "PB/2627/010"]);
    expect(numberSeries({ prefix: "", period: "NONE", separator: "-", start: 1, digits: 1 }, "2026-12-25", "2026-27", 1)).toEqual(["1"]);
  });
});

describe("invoice validation", () => {
  it("accepts a normal invoice", () => expect(errorsFor({})).toEqual({}));
  it("needs at least one item", () => expect(errorsFor({ items: [] })).toHaveProperty("items"));
  it("caps the number of items", () => expect(errorsFor({ items: Array.from({ length: 101 }, () => item()) })).toHaveProperty("items"));
  it.each([
    [{ items: [item({ quantity: "-2" })] }, "items.0.quantity"], [{ items: [item({ quantity: "0" })] }, "items.0.quantity"],
    [{ items: [item({ unitPrice: "-1" })] }, "items.0.unitPrice"], [{ items: [item({ name: "  " })] }, "items.0.name"],
    [{ items: [item({ gstRate: "120" })] }, "items.0.gstRate"], [{ items: [item({ hsnSac: "123" })] }, "items.0.hsnSac"],
    [{ number: "INV 1" }, "number"], [{ number: "X".repeat(17) }, "number"], [{ issueDate: "2026-02-30" }, "issueDate"],
    [{ dueDate: "2026-12-01" }, "dueDate"], [{ placeOfSupply: "99" }, "placeOfSupply"], [{ notes: "bad\u0000byte" }, "notes"],
  ])("reports the right field %#", (overrides, field) => expect(errorsFor(overrides)).toHaveProperty([field]));
  it("needs a GSTIN to charge GST, and the state must match it", () => {
    const { seller } = invoiceBody();
    expect(errorsFor({ seller: { ...seller, gstin: "" } })).toHaveProperty(["seller.gstin"]);
    expect(errorsFor({ seller: { ...seller, gstin: "" }, taxMode: "NONE" })).toEqual({});
    expect(errorsFor({ seller: { ...seller, stateCode: "29" } })).toHaveProperty(["seller.stateCode"]);
  });
  it("rejects totals that would not fit the database", () => {
    expect(errorsFor({ items: [item({ quantity: "9999999", unitPrice: "9999999999.99" })] })).toHaveProperty("items");
  });
  it("strips unknown keys, so a client cannot smuggle in totals or a plan", () => {
    const parsed = invoiceSchema.parse({ ...invoiceBody(), grandTotal: "1", watermark: false, userId: "x" });
    expect(parsed).not.toHaveProperty("grandTotal");
    expect(parsed).not.toHaveProperty("watermark");
    expect(parsed).not.toHaveProperty("userId");
  });
  it("does not accept an invoice through the public document tools", () => {
    expect(toolDocumentSchema.safeParse({ kind: "INVOICE", data: invoiceBody() }).success).toBe(false);
  });
});

describe("document view", () => {
  const view = (overrides: Record<string, unknown> = {}, kind: Parameters<typeof buildDocumentView>[0] = "INVOICE") => {
    const doc = invoiceSchema.parse(invoiceBody(overrides)) as LineDocument;
    return buildDocumentView(kind, doc, calculateGst(gstInput(doc)));
  };
  it("names the document by its supplies", () => {
    expect(view().title).toBe("Tax Invoice");
    expect(view({ items: [item({ treatment: "EXEMPT" })] }).title).toBe("Bill of Supply");
    expect(view({ taxMode: "NONE" }).title).toBe("Invoice");
    expect(view({}, "CHALLAN").title).toBe("Delivery Challan");
  });
  it("shows CGST and SGST within a state, IGST across states", () => {
    expect(cleanRows(view().totals)).toEqual({ Subtotal: "3,000.00", "Taxable value": "3,000.00", CGST: "270.00", SGST: "270.00" });
    expect(cleanRows(view({ placeOfSupply: "29" }).totals)).toEqual({ Subtotal: "3,000.00", "Taxable value": "3,000.00", IGST: "540.00" });
  });
  it("groups the tax summary by HSN and rate", () => {
    const { taxSummary } = view({ items: [item(), item(), item({ gstRate: "5" }), item({ hsnSac: "9983" })] });
    expect(taxSummary?.rows).toEqual([
      ["9403", "6,000.00", "9%", "540.00", "9%", "540.00"], ["9403", "3,000.00", "2.5%", "75.00", "2.5%", "75.00"], ["9983", "3,000.00", "9%", "270.00", "9%", "270.00"],
    ]);
  });
  it("prints a quarter-percent rate without losing digits", () => {
    expect(view({ items: [item({ gstRate: "0.25" })] }).taxSummary?.rows[0]).toContain("0.125%");
  });
  it("adds the export endorsement to zero-rated supplies", () => {
    expect(view({ placeOfSupply: "96", items: [item({ treatment: "ZERO_RATED" })] }).statements.join(" ")).toMatch(/letter of undertaking/);
  });
  it("adds the other export endorsement when IGST is charged on an export", () => {
    const paid = /export, on payment of integrated tax/;
    expect(view({ placeOfSupply: "96" }).statements.join(" ")).toMatch(paid);
    expect(view({ placeOfSupply: "29" }).statements.join(" ")).not.toMatch(paid);
    expect(view({ placeOfSupply: "96", items: [item({ treatment: "ZERO_RATED" })] }).statements.join(" ")).not.toMatch(paid);
  });
  it("picks readable text for a brand colour", () => {
    expect(readableOn("#ffe04d")).toBe("#14172a");
    expect(readableOn("#1f2540")).toBe("#ffffff");
  });
});
