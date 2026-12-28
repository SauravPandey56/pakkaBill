import "server-only";
import { getDb } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { getAsset, getBusiness } from "@/modules/business/service";
import { gstInput, type ToolDocument } from "@/modules/documents/schema";
import { DEFAULT_TEMPLATE, PREMIUM_TEMPLATE_KEYS } from "@/modules/documents/templates";
import { buildDocumentView, buildReceiptView } from "@/modules/documents/view";
import { calculateGst } from "@/modules/gst/engine";
import { getInvoice } from "@/modules/invoice/service";
import { getEntitlements } from "@/modules/subscription/entitlements";
import { renderPdf } from "@/modules/pdf/render";

/** Rule 48 wording for invoices, Rule 55 wording for challans. */
const INVOICE_COPIES = ["Original for recipient", "Duplicate for transporter", "Triplicate for supplier"];
const CHALLAN_COPIES = ["Original for consignee", "Duplicate for transporter", "Triplicate for consigner"];

/**
 * Drawing a PDF takes about 10 ms a row, so the limit is on rows, not only on files.
 * Enough for 300 ordinary invoices in ten minutes, or for 120 quotations from one network without an account.
 */
export const limitPdfWork = (who: string, rows: number, { copies = 1, visitor = false } = {}) => rateLimit(`pdf-rows:${who}`, visitor ? 600 : 1500, 600, Math.max(5, rows) * copies);

/** Letters, digits, dots, dashes only: safe inside a Content-Disposition header. */
const fileName = (parts: string[]) => `${parts.join("-").replace(/[^A-Za-z0-9.-]+/g, "-")}.pdf`;

/** Everything the plan affects is looked up here, at export time. Callers cannot pass it in. */
async function brandingFor(userId: string | null) {
  if (!userId) return { watermark: true, brandColor: null, logo: null, signature: null, premiumTemplates: false };
  const db = await getDb();
  const [entitlements, business, logo, signature] = await Promise.all([
    getEntitlements(db, userId), getBusiness(userId), getAsset(userId, "LOGO"), getAsset(userId, "SIGNATURE"),
  ]);
  return {
    watermark: entitlements.watermark,
    premiumTemplates: entitlements.premiumTemplates,
    brandColor: entitlements.branding ? business?.brandColor : null,
    logo: entitlements.branding ? logo?.bytes : null,
    signature: signature?.bytes,
  };
}

export async function invoicePdf(userId: string, invoiceId: string, threeCopies: boolean): Promise<{ bytes: Buffer; fileName: string }> {
  const [{ input, result }, branding] = await Promise.all([getInvoice(userId, invoiceId), brandingFor(userId)]);
  const allowed = branding.premiumTemplates || !PREMIUM_TEMPLATE_KEYS.includes(input.templateKey);
  await limitPdfWork(userId, input.items.length, { copies: threeCopies ? 3 : 1 });
  const options = { ...branding, copies: threeCopies ? INVOICE_COPIES : undefined, templateKey: allowed ? input.templateKey : DEFAULT_TEMPLATE };
  const bytes = await renderPdf({ kind: "LINES", view: buildDocumentView("INVOICE", input, result), options }, false);
  return { bytes, fileName: fileName(["invoice", input.number]) };
}

export async function toolPdf(userId: string | null, document: ToolDocument): Promise<{ bytes: Buffer; fileName: string }> {
  const branding = await brandingFor(userId);
  const name = fileName([document.kind.toLowerCase(), document.data.number]);
  const visitor = userId === null;
  if (document.kind === "RECEIPT") return { bytes: await renderPdf({ kind: "RECEIPT", view: buildReceiptView(document.data), options: branding }, visitor), fileName: name };
  const view = buildDocumentView(document.kind, document.data, calculateGst(gstInput(document.data)));
  const options = { ...branding, templateKey: DEFAULT_TEMPLATE, copies: document.kind === "CHALLAN" ? CHALLAN_COPIES : undefined };
  return { bytes: await renderPdf({ kind: "LINES", view, options }, visitor), fileName: name };
}
