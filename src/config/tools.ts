/** The eight free tools. Navigation, the sitemap and each tool page read this list. */
export const TOOLS = [
  { slug: "gst-calculator", name: "GST calculator", line: "Add or remove GST and see the CGST, SGST or IGST." },
  { slug: "quotation-generator", name: "Quotation generator", line: "Price a job, download the PDF, turn it into an invoice." },
  { slug: "receipt-generator", name: "Receipt generator", line: "Acknowledge a payment with the amount in words." },
  { slug: "proforma-invoice-generator", name: "Proforma invoice generator", line: "Tell a buyer the full cost before you supply." },
  { slug: "delivery-challan-generator", name: "Delivery challan generator", line: "Move goods for job work, approval or exhibition." },
  { slug: "profit-margin-calculator", name: "Profit margin calculator", line: "Margin, markup and the price that earns them." },
  { slug: "discount-calculator", name: "Discount calculator", line: "Final price after one discount or two." },
  { slug: "invoice-number-generator", name: "Invoice number generator", line: "A number series that follows GST Rule 46." },
] as const;

export type ToolSlug = (typeof TOOLS)[number]["slug"];
export const toolBySlug = (slug: ToolSlug) => TOOLS.find((tool) => tool.slug === slug)!;
