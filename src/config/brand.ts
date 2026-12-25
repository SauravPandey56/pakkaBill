/**
 * Provisional development identity. Change it here before launch: every page,
 * email, PDF footer and metadata tag reads from this object.
 */
export const brand = {
  name: "PakkaBill",
  tagline: "GST invoices for Indian business",
  description:
    "Make GST invoices, quotations and receipts online. CGST, SGST and IGST worked out for you, with print-ready A4 PDFs.",
  /** Under the tagline in the site footer. */
  summary: "Create invoices, manage business documents and simplify everyday billing.",
  /** Shown to everyone under "Connect" in the site footer. */
  links: {
    email: "pandeysaurav108@gmail.com",
    linkedin: "https://www.linkedin.com/in/sauravpandey56",
    github: "https://github.com/SauravPandey56",
    repository: "https://github.com/SauravPandey56/pakkaBill",
  },
  supportEmail: "support@example.com",
  /** Shown in the legal pages. Replace with the registered entity. */
  legalEntity: "the operator of PakkaBill",
  jurisdiction: "India",
} as const;
