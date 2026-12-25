import { isIsoDate } from "@/lib/dates";
import { parseDecimal } from "@/lib/money";
import { calculateGst, GstInputError, type GstResult } from "@/modules/gst/engine";
import { gstInput, type ItemInput, type LineDocument, type LineDocumentKind } from "./schema";
import { buildDocumentView, type DocumentView } from "./view";

/** Blank or half-typed numbers count as zero so the preview keeps up with the keyboard. */
function lenient(item: ItemInput): ItemInput {
  const number = (value: string, scale: number, fallback: string) => (parseDecimal(value, scale) === null ? fallback : value);
  const quantity = number(item.quantity, 3, "1");
  return {
    ...item,
    quantity: parseDecimal(quantity, 3) === 0n ? "1" : quantity,
    unitPrice: number(item.unitPrice, 2, "0"),
    discountValue: number(item.discountValue, 2, "0"),
    gstRate: number(item.gstRate, 2, "0"),
  };
}

/** Calculates a document that is still being typed. Saving uses the strict schema instead. */
export function previewDocument(kind: LineDocumentKind, draft: LineDocument): { view: DocumentView; result: GstResult } {
  const date = (value: string | undefined) => (value && isIsoDate(value) ? value : "");
  let items = draft.items.map(lenient);
  let result: GstResult | undefined;
  // Each pass clears one impossible value, such as a discount above the line total.
  while (!result) {
    try {
      result = calculateGst(gstInput({ ...draft, items }));
    } catch (error) {
      if (!(error instanceof GstInputError)) throw error;
      items = items.map((item, i) => (i === error.lineIndex ? { ...item, [error.field]: error.field === "quantity" ? "1" : "0" } : item));
    }
  }
  const doc = { ...draft, items, issueDate: date(draft.issueDate) || "2000-01-01", dueDate: date(draft.dueDate), validUntil: date(draft.validUntil) };
  const view = buildDocumentView(kind, doc, result);
  if (!date(draft.issueDate)) view.meta = view.meta.map((row) => (row.label === "Date" ? { ...row, value: "-" } : row));
  return { view, result };
}
