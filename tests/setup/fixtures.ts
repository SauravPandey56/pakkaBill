import { gstinCheckCharacter } from "@/modules/gst/gstin";
import type { InvoiceInput, ItemInput } from "@/modules/documents/schema";
import { invoiceSchema } from "@/modules/documents/schema";

/** Builds a structurally valid GSTIN for a state. Not a registered number. */
export function gstinFor(state: string, pan = "AAPFU0939F"): string {
  const first14 = `${state}${pan}1Z`;
  return first14 + gstinCheckCharacter(first14);
}

export const item = (overrides: Partial<ItemInput> = {}) => ({
  name: "Steel shelf", description: "", hsnSac: "9403", unit: "pcs", quantity: "2", unitPrice: "1500.00",
  discountType: "PERCENT" as const, discountValue: "0", treatment: "TAXABLE" as const, gstRate: "18", ...overrides,
});

export const invoiceBody = (overrides: Record<string, unknown> = {}) => ({
  number: "INV-0001", issueDate: "2026-12-10", dueDate: "2026-12-25", status: "ISSUED", templateKey: "classic",
  taxMode: "GST", pricesIncludeTax: false, roundOff: true, placeOfSupply: "27",
  seller: { name: "Rao Traders", address: "14 Laxmi Road\nPune 411030", stateCode: "27", gstin: gstinFor("27"), email: "sales@rao.test", phone: "+91 98200 00000" },
  customer: { name: "Mehta Stores", address: "Nashik", gstin: "", email: "", phone: "" },
  payment: { bankName: "", accountName: "", accountNumber: "", ifsc: "", upiId: "rao@upi" },
  paymentTerms: "Due in 15 days", notes: "", signatoryName: "A. Rao", items: [item()], ...overrides,
});

export const invoiceInput = (overrides: Record<string, unknown> = {}): InvoiceInput => invoiceSchema.parse(invoiceBody(overrides));

export async function makeUser(email = `user-${crypto.randomUUID()}@pakka.test`, role: "USER" | "ADMIN" = "USER") {
  const { getDb } = await import("@/lib/db");
  const db = await getDb();
  return db.user.create({ data: { email, name: "Test User", role, emailVerifiedAt: new Date() } });
}

export async function makePremium(userId: string, end = new Date(Date.now() + 20 * 86_400_000), extra: Record<string, unknown> = {}) {
  const { getDb } = await import("@/lib/db");
  const db = await getDb();
  return db.subscription.create({
    data: { userId, providerSubscriptionId: `sub_${crypto.randomUUID().replaceAll("-", "")}`, providerPlanId: "plan_premium", status: "ACTIVE", amountPaise: 24900, currentPeriodEnd: end, ...extra },
  });
}
