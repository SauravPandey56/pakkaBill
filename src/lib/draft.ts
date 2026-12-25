import type { InvoiceInput } from "@/modules/documents/schema";

/**
 * Hands a document from a public tool to the invoice editor. It stays in this
 * browser tab, so it survives sign-in and never appears in a URL.
 */
export type InvoiceDraft = Partial<Pick<InvoiceInput, "customer" | "items" | "placeOfSupply" | "taxMode" | "pricesIncludeTax" | "roundOff" | "paymentTerms" | "notes" | "seller" | "payment" | "signatoryName">>;

const KEY = "pb_invoice_draft";

export const saveDraft = (draft: InvoiceDraft) => sessionStorage.setItem(KEY, JSON.stringify(draft));

export function readDraft(): InvoiceDraft | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "null") as InvoiceDraft | null;
  } catch {
    return null;
  }
}

export const clearDraft = () => sessionStorage.removeItem(KEY);
export const DRAFT_EDITOR_PATH = "/dashboard/invoices/new?from=draft";

/** Opens the editor with a draft. A full page load, for the reason given in AppLink. */
export function openInEditor(draft: InvoiceDraft) {
  saveDraft(draft);
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- on purpose, as above
  location.assign(DRAFT_EDITOR_PATH);
}
