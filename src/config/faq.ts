import { brand } from "./brand";
import { FREE_INVOICE_LIMIT, PREMIUM_PRICE_LABEL } from "./plans";

export interface Question { q: string; a: string; home?: boolean }

export const FAQ: { heading: string; questions: Question[] }[] = [
  {
    heading: "Plans and payment",
    questions: [
      { home: true, q: "What do I get for free?", a: `${FREE_INVOICE_LIMIT} invoices every calendar month, GST worked out, two templates and PDF downloads with a ${brand.name} watermark. The count starts again on the 1st, Indian time.` },
      { home: true, q: "What does Premium add?", a: `For ${PREMIUM_PRICE_LABEL} a month: unlimited invoices, PDFs without the watermark, your own logo and brand colour, and three more templates.` },
      { q: "Does deleting an invoice give me another free one?", a: "No. The monthly count goes up when an invoice is created and does not go down." },
      { q: "Does editing an invoice use up the count?", a: "Only if you change the number of an invoice you have already issued. That makes it a different bill, so it counts as a new one. Every other edit is free, and so is downloading the PDF." },
      { home: true, q: "What happens to my invoices if I stop paying?", a: "They stay in your account. You can still open, edit and download every one of them. PDFs carry the watermark again and new invoices go back to the free limit." },
      { q: "How do I cancel?", a: "Open Billing in your dashboard and choose Cancel Premium. It stays on until the end of the month you have paid for, and you are not charged again." },
      { q: "What happens to Premium if I get a refund?", a: "A full refund ends Premium as soon as Razorpay confirms it, and it does not renew. A part refund does not end it. Either way your invoices stay in your account and PDFs you have already downloaded do not change. New PDFs follow the plan you are on, and invoices already made that month count towards the free limit." },
      { q: "How are payments taken?", a: "Through Razorpay. Your card or UPI details go to Razorpay and never reach our servers." },
    ],
  },
  {
    heading: "GST",
    questions: [
      { home: true, q: "How does it choose between CGST with SGST, and IGST?", a: "By comparing your state with the place of supply. If they match, the tax is split equally into CGST and SGST (UTGST in a union territory without a legislature). If they differ, all of it is IGST." },
      { q: "Which GST rates can I use?", a: "0%, 5%, 18% and 40%, and any custom rate. 12% and 28% are there too, for bills and corrections dated before 22 September 2025, when most goods and services moved off those rates. Check the rate for your own product with your accountant." },
      { home: true, q: "I am not registered under GST. Can I still use it?", a: "Yes. Turn GST off and the document becomes a plain invoice with no tax columns." },
      { home: true, q: "Does it file my GST returns?", a: `No. ${brand.name} makes documents. It does not connect to the GST portal, file returns, or create e-invoice numbers (IRN) or e-way bills.` },
      { q: "What about exports and exempt goods?", a: "Mark each line as taxable, zero-rated, nil-rated or exempt. A bill with only exempt or nil-rated lines is titled Bill of Supply instead of Tax Invoice." },
    ],
  },
  {
    heading: "Making documents",
    questions: [
      { q: "Can my customer pay through the invoice?", a: "Not directly. You can print your bank account and UPI ID on the invoice, and mark it as paid when the money arrives." },
      { q: "Can I print the three copies for goods?", a: "Yes. Choose three copies and the PDF comes marked Original for recipient, Duplicate for transporter and Triplicate for supplier." },
      { q: "Can I type in Hindi?", a: "Yes. Names, items and notes can be in Devanagari, and they print correctly in the PDF." },
      { q: "Do the free tools need an account?", a: "No. The calculators and the quotation, receipt, proforma and challan makers work without signing in. What you type there is not saved." },
    ],
  },
];

export const HOME_FAQ = FAQ.flatMap((group) => group.questions).filter((question) => question.home);
