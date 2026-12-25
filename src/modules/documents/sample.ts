import { gstinCheckCharacter } from "@/modules/gst/gstin";
import type { InvoiceInput, ItemInput } from "./schema";

/** Made-up details for demos. ABCDE1234F is the usual placeholder PAN. */
const SAMPLE_GSTIN = `27ABCDE1234F1Z${gstinCheckCharacter("27ABCDE1234F1Z")}`;

const item = (name: string, description: string, hsnSac: string, quantity: string, unitPrice: string): ItemInput => ({
  name, description, hsnSac, unit: "", quantity, unitPrice, discountType: "PERCENT", discountValue: "0", treatment: "TAXABLE", gstRate: "18",
});

export const SAMPLE_INVOICE: InvoiceInput = {
  number: "EX/26-27/041", issueDate: "2026-12-10", dueDate: "2026-12-25", status: "ISSUED", templateKey: "classic",
  taxMode: "GST", pricesIncludeTax: false, roundOff: true, placeOfSupply: "27",
  seller: { name: "Example Furniture Works", address: "Shop 4, Sample Road\nPune 411001", stateCode: "27", gstin: SAMPLE_GSTIN, email: "", phone: "" },
  customer: { name: "Sample Stores", address: "Nashik 422001", gstin: "", email: "", phone: "" },
  payment: { bankName: "", accountName: "", accountNumber: "", ifsc: "", upiId: "example@upi" },
  items: [
    item("Steel rack, 5 shelf", "Powder coated", "9403", "2", "1500"),
    item("Fitting and delivery", "", "998732", "1", "850"),
  ],
  paymentTerms: "Due in 15 days", notes: "", signatoryName: "A. Example",
};
