import type { BusinessInput } from "@/modules/business/schema";
import type { InvoiceInput, ItemInput, PaymentInput, SellerInput } from "./schema";

const EMPTY_SELLER: SellerInput = { name: "", address: "", stateCode: "", gstin: "", email: "", phone: "" };
const EMPTY_PAYMENT: PaymentInput = { bankName: "", accountName: "", accountNumber: "", ifsc: "", upiId: "" };

export const BLANK_ITEM: ItemInput = {
  name: "", description: "", hsnSac: "", unit: "", quantity: "1", unitPrice: "", discountType: "PERCENT", discountValue: "0", treatment: "TAXABLE", gstRate: "18",
};

/** A new document, filled from the business profile when there is one. */
export function blankInvoice({ business, number, today }: { business: BusinessInput | null; number: string; today: string }): InvoiceInput {
  const pick = <T extends object>(empty: T): T =>
    (business ? Object.fromEntries(Object.keys(empty).map((key) => [key, business[key as keyof BusinessInput]])) : { ...empty }) as T;
  return {
    number, issueDate: today, dueDate: "", status: "ISSUED", templateKey: "classic",
    // Only a registered business may charge GST.
    taxMode: business && !business.gstin ? "NONE" : "GST",
    pricesIncludeTax: false, roundOff: true, placeOfSupply: business?.stateCode ?? "",
    seller: pick(EMPTY_SELLER), customer: { name: "", address: "", gstin: "", email: "", phone: "" }, payment: pick(EMPTY_PAYMENT),
    items: [{ ...BLANK_ITEM }],
    paymentTerms: business?.defaultTerms ?? "", notes: business?.defaultNotes ?? "", signatoryName: business?.signatoryName ?? "",
  };
}
