import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { parseDecimal } from "@/lib/money";
import { calculateGst, GstInputError, supplyTypeFor } from "@/modules/gst/engine";
import { isValidGstin } from "@/modules/gst/gstin";
import { isPlaceOfSupply, isStateCode } from "@/modules/gst/states";

/** Shared by the browser forms and the server. The server always re-validates. */

// Control characters except tab, newline and carriage return, and halves of broken Unicode pairs.
const UNSUPPORTED = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\p{Surrogate}]/u;

/** Lines are limited as well as characters: each one takes space, and work, in the PDF. */
export const text = (max: number, lines = 1) =>
  z.string().trim().max(max, `Keep this under ${max} characters`)
    .refine((value) => !UNSUPPORTED.test(value), "Remove unsupported characters")
    .refine((value) => value.split("\n").length <= lines, lines === 1 ? "Keep this on one line" : `Keep this to ${lines} lines`);
const required = (max: number, message: string) => text(max).refine((value) => value.length > 0, message);
const optionalText = (max: number, lines?: number) => text(max, lines).default("");

const isoDate = z.string().refine(isIsoDate, "Enter a valid date");
const optionalDate = z.union([z.literal(""), isoDate]).default("");

export const gstinField = z.string().trim().toUpperCase()
  .refine((value) => value === "" || isValidGstin(value), "Check this GSTIN: the format or check digit is wrong")
  .default("");
export const emailField = z.union([z.literal(""), z.email("Enter a valid email address").max(254)]).default("");
export const phoneField = z.string().trim()
  .regex(/^$|^\+?[\d\s-]{7,20}$/, "Enter a valid phone number").default("");
export const ifscField = z.string().trim().toUpperCase()
  .regex(/^$|^[A-Z]{4}0[A-Z0-9]{6}$/, "Enter a valid 11-character IFSC").default("");
export const upiField = z.string().trim()
  .regex(/^$|^[\w.-]{2,256}@[A-Za-z][A-Za-z0-9.-]{1,63}$/, "Enter a valid UPI ID, like name@bank").default("");
export const accountNumberField = z.string().trim()
  .regex(/^$|^\d{6,18}$/, "Enter 6 to 18 digits").default("");
export const stateCodeField = z.string().refine(isStateCode, "Choose a state");

const decimal = (scale: number, max: string, message: string) => z.string().trim().refine((value) => {
  const parsed = parseDecimal(value, scale);
  return parsed !== null && parsed <= parseDecimal(max, scale)!;
}, message);

export const sellerSchema = z.object({
  name: required(120, "Enter your business name"),
  address: optionalText(400, 8),
  stateCode: stateCodeField,
  gstin: gstinField,
  email: emailField,
  phone: phoneField,
});

export const customerSchema = z.object({
  name: required(120, "Enter the customer name"),
  address: optionalText(400, 8),
  gstin: gstinField,
  email: emailField,
  phone: phoneField,
});

export const paymentSchema = z.object({
  bankName: optionalText(80),
  accountName: optionalText(120),
  accountNumber: accountNumberField,
  ifsc: ifscField,
  upiId: upiField,
});

export const itemSchema = z.object({
  name: required(160, "Enter an item name"),
  description: optionalText(500, 6),
  hsnSac: z.string().trim().regex(/^$|^(\d{4}|\d{6}|\d{8})$/, "HSN/SAC has 4, 6 or 8 digits").default(""),
  unit: optionalText(12),
  quantity: decimal(3, "9999999.999", "Enter a quantity with up to 3 decimals"),
  unitPrice: decimal(2, "9999999999.99", "Enter a price with up to 2 decimals"),
  discountType: z.enum(["PERCENT", "AMOUNT"]).default("PERCENT"),
  discountValue: decimal(2, "9999999999.99", "Enter a valid discount").default("0"),
  treatment: z.enum(["TAXABLE", "ZERO_RATED", "NIL_RATED", "EXEMPT"]).default("TAXABLE"),
  gstRate: decimal(2, "100", "Enter a rate between 0 and 100").default("0"),
});

/** GST Rule 46(b): up to 16 letters, digits, hyphens and slashes. */
export const documentNumber = z.string().trim()
  .regex(/^[A-Za-z0-9/-]{1,16}$/, "Use 1 to 16 letters, digits, - or /");

export const MAX_ITEMS = 100;
/** Item names and descriptions together. Beyond this the PDF runs to dozens of pages. */
const MAX_ITEM_TEXT = 12_000;
/** 999 crore, before and after discount. Keeps every stored amount inside NUMERIC(16,2). */
export const MAX_GRAND_TOTAL_PAISE = 999_99_99_99_999n;

const baseShape = {
  number: documentNumber,
  issueDate: isoDate,
  taxMode: z.enum(["GST", "NONE"]),
  pricesIncludeTax: z.boolean().default(false),
  roundOff: z.boolean().default(true),
  placeOfSupply: z.string().refine(isPlaceOfSupply, "Choose the place of supply"),
  seller: sellerSchema,
  customer: customerSchema,
  payment: paymentSchema,
  items: z.array(itemSchema).min(1, "Add at least one item").max(MAX_ITEMS, `Use up to ${MAX_ITEMS} items`),
  paymentTerms: optionalText(300, 4),
  notes: optionalText(1000, 25),
  signatoryName: optionalText(80),
};

type BaseDocument = z.infer<z.ZodObject<typeof baseShape>>;

/** Rules that need more than one field. */
function checkDocument(doc: BaseDocument, ctx: z.RefinementCtx) {
  const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });
  if (doc.taxMode === "GST" && !doc.seller.gstin) {
    issue(["seller", "gstin"], "A GSTIN is needed to charge GST. Turn GST off if you are not registered.");
  }
  if (doc.seller.gstin && doc.seller.gstin.slice(0, 2) !== doc.seller.stateCode) {
    issue(["seller", "stateCode"], "This state does not match the first two digits of your GSTIN");
  }
  if (doc.items.reduce((sum, item) => sum + item.name.length + item.description.length, 0) > MAX_ITEM_TEXT) {
    issue(["items"], "The item descriptions are too long for one document. Shorten them.");
  }
  try {
    const { totals } = calculateGst(gstInput(doc));
    if (totals.grandTotal > MAX_GRAND_TOTAL_PAISE || totals.subtotal > MAX_GRAND_TOTAL_PAISE) issue(["items"], "The total is above the ₹999 crore limit");
  } catch (error) {
    if (!(error instanceof GstInputError)) throw error;
    issue(["items", error.lineIndex, error.field], error.message);
  }
}

export const gstInput = (doc: Pick<BaseDocument, "taxMode" | "pricesIncludeTax" | "roundOff" | "placeOfSupply" | "items"> & { seller: { stateCode: string } }) => ({
  taxMode: doc.taxMode,
  pricesIncludeTax: doc.pricesIncludeTax,
  roundOff: doc.roundOff,
  supplyType: supplyTypeFor(doc.seller.stateCode, doc.placeOfSupply),
  lines: doc.items,
});

export const invoiceSchema = z.object({
  ...baseShape,
  dueDate: optionalDate,
  status: z.enum(["DRAFT", "ISSUED", "PAID", "CANCELLED"]).default("ISSUED"),
  templateKey: z.string().regex(/^[a-z]{1,30}$/).default("classic"),
}).superRefine((doc, ctx) => {
  checkDocument(doc, ctx);
  if (doc.dueDate && doc.dueDate < doc.issueDate) {
    ctx.addIssue({ code: "custom", path: ["dueDate"], message: "Due date cannot be before the invoice date" });
  }
});

const withValidity = z.object({ ...baseShape, validUntil: optionalDate }).superRefine((doc, ctx) => {
  checkDocument(doc, ctx);
  if (doc.validUntil && doc.validUntil < doc.issueDate) {
    ctx.addIssue({ code: "custom", path: ["validUntil"], message: "This cannot be before the document date" });
  }
});

export const CHALLAN_REASONS = [
  "Job work",
  "Supply on approval",
  "Goods sent for exhibition",
  "Supply of liquid gas, quantity not known",
  "Goods sent in lots",
  "Other movement without supply",
] as const;

const challanSchema = z.object({
  ...baseShape,
  reason: z.enum(CHALLAN_REASONS).default("Job work"),
  transporter: optionalText(120),
  vehicleNumber: z.string().trim().toUpperCase().regex(/^$|^[A-Z0-9 -]{4,15}$/, "Enter a valid vehicle number").default(""),
  ewayBill: z.string().trim().regex(/^$|^\d{12}$/, "An e-way bill number has 12 digits").default(""),
}).superRefine(checkDocument);

export const PAYMENT_MODES = ["UPI", "Cash", "Bank transfer", "Cheque", "Card", "Other"] as const;

const receiptSchema = z.object({
  number: documentNumber,
  issueDate: isoDate,
  seller: sellerSchema,
  customer: customerSchema,
  amount: decimal(2, "9999999999.99", "Enter an amount with up to 2 decimals")
    .refine((value) => (parseDecimal(value, 2) ?? 0n) > 0n, "Enter an amount above 0"),
  mode: z.enum(PAYMENT_MODES).default("UPI"),
  reference: optionalText(60),
  towards: required(200, "Say what the payment was for"),
  notes: optionalText(1000, 25),
  signatoryName: optionalText(80),
});

/** Stateless documents made by the public tools. */
export const toolDocumentSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("QUOTATION"), data: withValidity }),
  z.object({ kind: z.literal("PROFORMA"), data: withValidity }),
  z.object({ kind: z.literal("CHALLAN"), data: challanSchema }),
  z.object({ kind: z.literal("RECEIPT"), data: receiptSchema }),
]);

export type InvoiceInput = z.infer<typeof invoiceSchema>;
export type InvoiceFormValues = z.input<typeof invoiceSchema>;
export type ItemInput = z.infer<typeof itemSchema>;
export type SellerInput = z.infer<typeof sellerSchema>;
export type CustomerInput = z.infer<typeof customerSchema>;
export type PaymentInput = z.infer<typeof paymentSchema>;
export type QuotationInput = z.infer<typeof withValidity>;
export type ChallanInput = z.infer<typeof challanSchema>;
export type ReceiptInput = z.infer<typeof receiptSchema>;
export type ToolDocument = z.infer<typeof toolDocumentSchema>;
export type LineDocumentKind = "INVOICE" | "QUOTATION" | "PROFORMA" | "CHALLAN";
export type LineDocument = BaseDocument & Partial<{
  dueDate: string; validUntil: string; status: InvoiceInput["status"];
  reason: string; transporter: string; vehicleNumber: string; ewayBill: string;
}>;

/** Flattens Zod issues into { "items.0.quantity": "message" }, keeping the first message per field. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) fields[issue.path.join(".")] ??= issue.message;
  return fields;
}
