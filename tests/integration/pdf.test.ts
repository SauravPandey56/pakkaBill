import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { brand } from "@/config/brand";
import { getDb } from "@/lib/db";
let db: Awaited<ReturnType<typeof getDb>>;
beforeAll(async () => { db = await getDb(); });
import { saveAsset } from "@/modules/business/service";
import { toolDocumentSchema } from "@/modules/documents/schema";
import { createInvoice } from "@/modules/invoice/service";
import { invoicePdf, toolPdf } from "@/modules/pdf/service";
import { invoiceBody, invoiceInput, item, makePremium, makeUser } from "../setup/fixtures";
import { readPdf } from "../setup/pdf";

const WATERMARK = `Made with ${brand.name} Free`;
const make = async (userId: string, overrides = {}) => (await createInvoice(userId, invoiceInput(overrides), crypto.randomUUID())).id;
const read = async (userId: string, id: string, threeCopies = false) => readPdf((await invoicePdf(userId, id, threeCopies)).bytes);
const count = (text: string, needle: string) => text.split(needle).length - 1;

describe("invoice PDF", () => {
  it("is A4, watermarked for a free user, and carries the figures", async () => {
    const user = await makeUser();
    const pdf = await read(user.id, await make(user.id));
    expect([Math.round(pdf.width), Math.round(pdf.height)]).toEqual([595, 842]);
    expect(pdf.pages).toHaveLength(1);
    expect(pdf.text).toContain(WATERMARK);
    for (const expected of ["Tax Invoice", "Rao Traders", "GSTIN 27AAPFU0939F1ZV", "Mehta Stores", "INV-0001", "Maharashtra (27)", "3,000.00", "270.00", "₹3,540.00", "Rupees Three Thousand Five Hundred Forty Only", "Authorised signatory", "Page 1 of 1"]) {
      expect(pdf.text).toContain(expected);
    }
    expect(pdf.outside).toBe(0);
  });

  it("has no watermark for Premium, and gets it back after expiry", async () => {
    const user = await makeUser();
    const subscription = await makePremium(user.id);
    const id = await make(user.id, { templateKey: "band" });
    expect((await read(user.id, id)).text).not.toContain(WATERMARK);
    await db.subscription.update({ where: { id: subscription.id }, data: { status: "CANCELLED", currentPeriodEnd: new Date(Date.now() - 1000) } });
    expect((await read(user.id, id)).text).toContain(WATERMARK);
  });

  it("breaks 100 items over several pages with headers, footers and a watermark on each", async () => {
    const user = await makeUser();
    const items = Array.from({ length: 100 }, (_, i) => item({ name: `Item number ${i + 1}`, description: i % 3 ? "" : "Powder coated, with fixings and a one-year warranty" }));
    const pdf = await read(user.id, await make(user.id, { items }));
    expect(pdf.pages.length).toBeGreaterThan(3);
    pdf.pages.forEach((page, i) => {
      expect(page).toContain(`Page ${i + 1} of ${pdf.pages.length}`);
      expect(count(page, WATERMARK)).toBe(3);
      if (i > 0) expect(page).toContain("Tax Invoice INV-0001, Rao Traders, continued");
    });
    for (let i = 1; i <= 100; i++) expect(pdf.text).toMatch(new RegExp(`Item number ${i}\\b`));
    expect(pdf.outside).toBe(0);
  });

  it("keeps very long words and huge amounts inside the page", async () => {
    const user = await makeUser();
    const pdf = await read(user.id, await make(user.id, {
      customer: { name: "W".repeat(120), address: "x".repeat(400) }, notes: "y".repeat(900),
      items: [item({ name: "Z".repeat(160), quantity: "99", unitPrice: "9999999.99", discountValue: "1.5" })],
    }));
    expect(pdf.outside).toBe(0);
  });

  it("prints Hindi names", async () => {
    const user = await makeUser();
    const pdf = await read(user.id, await make(user.id, { customer: { name: "शर्मा जनरल स्टोर" } }));
    expect(pdf.text.replace(/\s/g, "")).toMatch(/[\u0900-\u097f]{6,}/);
  });

  it("labels three copies for the recipient, transporter and supplier", async () => {
    const user = await makeUser();
    const pdf = await read(user.id, await make(user.id), true);
    expect(pdf.pages).toHaveLength(3);
    ["Original for recipient", "Duplicate for transporter", "Triplicate for supplier"].forEach((label, i) => expect(pdf.pages[i]).toContain(label));
    expect(pdf.pages[2]).toContain("Page 1 of 1");
  });

  it("uses the logo and signature only as far as the plan allows", async () => {
    const png = await sharp({ create: { width: 300, height: 100, channels: 3, background: "#aa3355" } }).png().toBuffer();
    const user = await makeUser();
    const subscription = await makePremium(user.id);
    await saveAsset(user.id, "LOGO", png);
    const id = await make(user.id);
    const images = async () => ((await invoicePdf(user.id, id, false)).bytes.toString("latin1").match(/\/Subtype \/Image/g) ?? []).length;
    const withLogo = await images();
    await db.subscription.delete({ where: { id: subscription.id } });
    expect(await images()).toBeLessThan(withLogo);
    expect(await db.businessAsset.count()).toBe(1);
  });

  it.each(["classic", "compact", "letterhead", "band", "ledger"])("renders the %s template", async (templateKey) => {
    const user = await makeUser();
    await makePremium(user.id);
    const pdf = await read(user.id, await make(user.id, { templateKey, placeOfSupply: "29" }));
    expect(pdf.text).toContain("₹3,540.00");
    expect(pdf.text).toContain("IGST");
    expect(pdf.outside).toBe(0);
  });
});

describe("tool PDFs", () => {
  const { dueDate: _due, status: _status, templateKey: _template, ...base } = invoiceBody();
  it.each([
    ["QUOTATION", { ...base, validUntil: "2027-01-10" }, "Quotation"], ["PROFORMA", base, "Proforma Invoice"],
    ["CHALLAN", { ...base, vehicleNumber: "MH12AB1234" }, "Delivery Challan"],
    ["RECEIPT", { number: "RCT-1", issueDate: "2026-12-25", seller: base.seller, customer: base.customer, amount: "5000", mode: "UPI", towards: "Invoice INV-0001" }, "Payment Receipt"],
  ])("makes a watermarked %s for visitors and a clean one for Premium", async (kind, data, title) => {
    const document = toolDocumentSchema.parse({ kind, data });
    const visitor = await readPdf((await toolPdf(null, document)).bytes);
    expect(visitor.text).toContain(title);
    expect(visitor.text).toContain(WATERMARK);
    expect(visitor.outside).toBe(0);
    if (kind === "CHALLAN") ["Original for consignee", "Duplicate for transporter", "Triplicate for consigner"].forEach((label, i) => expect(visitor.pages[i]).toContain(label));
    const user = await makeUser();
    await makePremium(user.id);
    expect((await readPdf((await toolPdf(user.id, document)).bytes)).text).not.toContain(WATERMARK);
  });
});
