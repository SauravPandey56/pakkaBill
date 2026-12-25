/**
 * Provisional development identity. Change it here before launch: every page,
 * email, PDF footer and metadata tag reads from this object.
 */
export const brand = {
  name: "PakkaBill",
  tagline: "GST invoices for Indian business",
  description:
    "Make GST invoices, quotations and receipts online. CGST, SGST and IGST worked out for you, with print-ready A4 PDFs.",
  supportEmail: "support@example.com",
  /** Shown in the legal pages. Replace with the registered entity. */
  legalEntity: "the operator of PakkaBill",
  jurisdiction: "India",
} as const;
