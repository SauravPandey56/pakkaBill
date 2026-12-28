import { describe, expect, it } from "vitest";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { buildDocumentView, buildReceiptView } from "@/modules/documents/view";
import { gstInput, type LineDocument, type ReceiptInput } from "@/modules/documents/schema";
import { calculateGst } from "@/modules/gst/engine";
import { renderLineDocument, renderReceipt } from "@/modules/pdf/document";
import { renderLineDocumentPdfKit, renderReceiptPdfKit } from "@/modules/pdf/pdfkit";

async function readPdf(bytes: Buffer): Promise<{ pages: number; text: string; pageTexts: string[] }> {
  const doc = await getDocument({ data: new Uint8Array(bytes), useSystemFonts: true }).promise;
  const pageTexts: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    pageTexts.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
  }
  return { pages: pageTexts.length, text: pageTexts.join("\n"), pageTexts };
}

function sampleInvoice(itemCount = 3): LineDocument {
  return {
    number: "INV-2026-27/0042",
    issueDate: "2026-12-28",
    dueDate: "2027-01-12",
    taxMode: "GST",
    pricesIncludeTax: false,
    roundOff: true,
    placeOfSupply: "27",
    seller: {
      name: "PakkaBill Demo Traders",
      address: "12 MG Road\nMumbai",
      stateCode: "27",
      gstin: "27AAACP1234A1Z5",
      email: "billing@pakkabill.in",
      phone: "9876543210",
    },
    customer: {
      name: "Shree Ganesh Enterprises",
      address: "45 Park Street\nPune",
      gstin: "27BBBBB1234B1Z6",
      email: "accounts@ganesh.example",
      phone: "9123456780",
    },
    items: Array.from({ length: itemCount }, (_, i) => ({
      name: `Service item ${i + 1} पक्का बिल`,
      description: i === 0 ? "Monthly GST consulting" : "",
      hsnSac: "998314",
      unit: "Nos",
      quantity: String((i % 3) + 1),
      unitPrice: "1000.00",
      discountType: "PERCENT" as const,
      discountValue: i === 0 ? "10" : "0",
      treatment: "TAXABLE" as const,
      gstRate: "18",
    })),
    payment: {
      bankName: "HDFC Bank",
      accountName: "PakkaBill Demo Traders",
      accountNumber: "123456789012",
      ifsc: "HDFC0001234",
      upiId: "pakkabill@hdfcbank",
    },
    paymentTerms: "Pay within 15 days.",
    notes: "Thank you for your business.",
    signatoryName: "Rohan Sharma",
  };
}

const sampleReceipt: ReceiptInput = {
  number: "RCPT-007",
  issueDate: "2026-12-28",
  amount: "25000.00",
  mode: "UPI",
  reference: "UTR123456789",
  towards: "Invoice INV-2026-27/0042",
  seller: {
    name: "PakkaBill Demo Traders",
    address: "Mumbai",
    stateCode: "27",
    gstin: "27AAACP1234A1Z5",
    email: "billing@pakkabill.in",
    phone: "9876543210",
  },
  customer: {
    name: "Shree Ganesh Enterprises",
    address: "Pune",
    gstin: "",
    email: "",
    phone: "",
  },
  notes: "Received in full.",
  signatoryName: "Rohan Sharma",
};

describe("pdfkit Workers PDF renderer", () => {
  it("renders a single-page GST invoice matching react-pdf content and totals", async () => {
    const doc = sampleInvoice(3);
    const view = buildDocumentView("INVOICE", doc, calculateGst(gstInput(doc)));
    const opts = { templateKey: "classic", watermark: false, brandColor: "#1f2540" };

    const [kitPdf, reactPdf] = await Promise.all([
      readPdf(await renderLineDocumentPdfKit(view, opts)),
      readPdf(await renderLineDocument(view, opts)),
    ]);

    expect(kitPdf.pages).toBe(1);
    expect(reactPdf.pages).toBe(1);
    for (const needle of [
      "Tax Invoice",
      "PakkaBill Demo Traders",
      "27AAACP1234A1Z5",
      "Shree Ganesh Enterprises",
      "INV-2026-27/0042",
      "998314",
      "Tax summary",
      "HDFC Bank",
      "Pay within 15 days.",
      "Thank you for your business.",
      "Rohan Sharma",
      "Computer-generated document",
      "Page 1 of 1",
      view.grandTotal.value,
    ]) {
      expect(kitPdf.text).toContain(needle);
      expect(reactPdf.text).toContain(needle);
    }
    expect(kitPdf.text).not.toContain("Made with PakkaBill Free");
  });

  it("renders multi-page invoices with repeating headers, continued banner, and pagination", async () => {
    const doc = sampleInvoice(45);
    const view = buildDocumentView("INVOICE", doc, calculateGst(gstInput(doc)));
    const pdf = await readPdf(await renderLineDocumentPdfKit(view, { templateKey: "classic", watermark: true }));

    expect(pdf.pages).toBeGreaterThanOrEqual(2);
    expect(pdf.pageTexts[0]).toContain(`Page 1 of ${pdf.pages}`);
    expect(pdf.pageTexts[1]).toContain(`Page 2 of ${pdf.pages}`);
    expect(pdf.pageTexts[1]).toContain("continued");
    expect(pdf.pageTexts[1]).toContain("HSN/SAC");
    expect(pdf.text).toContain("Made with PakkaBill Free");
    expect(pdf.text).toContain("Created with PakkaBill, free plan");
  });

  it("renders three-copy invoices with one page set per statutory copy label", async () => {
    const doc = sampleInvoice(3);
    const view = buildDocumentView("INVOICE", doc, calculateGst(gstInput(doc)));
    const copies = ["Original for recipient", "Duplicate for transporter", "Triplicate for supplier"];
    const pdf = await readPdf(await renderLineDocumentPdfKit(view, { templateKey: "classic", watermark: false, copies }));

    expect(pdf.pages).toBe(3);
    for (let i = 0; i < 3; i++) {
      expect(pdf.pageTexts[i]).toContain(copies[i]!);
      expect(pdf.pageTexts[i]).toContain("Page 1 of 1");
    }
  });

  it.each(["classic", "compact", "letterhead", "band", "ledger"])("renders template '%s' cleanly", async (templateKey) => {
    const doc = sampleInvoice(2);
    const view = buildDocumentView("INVOICE", doc, calculateGst(gstInput(doc)));
    const bytes = await renderLineDocumentPdfKit(view, { templateKey, watermark: false, brandColor: "#0e7490" });
    const pdf = await readPdf(bytes);

    expect(pdf.pages).toBe(1);
    expect(pdf.text).toContain("Tax Invoice");
    expect(pdf.text).toContain(view.grandTotal.value);
  });

  it("renders payment receipts matching react-pdf key fields", async () => {
    const view = buildReceiptView(sampleReceipt);
    const [kitPdf, reactPdf] = await Promise.all([
      readPdf(await renderReceiptPdfKit(view, { watermark: false })),
      readPdf(await renderReceipt(view, { watermark: false })),
    ]);

    expect(kitPdf.pages).toBe(1);
    expect(reactPdf.pages).toBe(1);
    for (const needle of [
      "Payment Receipt",
      "RCPT-007",
      "Shree Ganesh Enterprises",
      "UTR123456789",
      "Received in full.",
      view.amount,
      view.words,
    ]) {
      expect(kitPdf.text).toContain(needle);
      expect(reactPdf.text).toContain(needle);
    }
  });
});
