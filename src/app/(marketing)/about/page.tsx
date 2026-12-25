import Link from "next/link";
import { DocumentSheet } from "@/components/invoice/document-sheet";
import { ClosingStrip, Leaf } from "@/components/marketing/sections";
import { Chit } from "@/components/motion/story-figures";
import { brand } from "@/config/brand";
import { FREE_INVOICE_LIMIT } from "@/config/plans";
import { pageMetadata } from "@/lib/site";
import { previewDocument } from "@/modules/documents/preview";
import { SAMPLE_INVOICE } from "@/modules/documents/sample";

export const metadata = pageMetadata({
  title: "About",
  description: `Why ${brand.name} exists, what it does, and what it does not claim to do.`,
  path: "/about",
});

export default function AboutPage() {
  const { view } = previewDocument("INVOICE", SAMPLE_INVOICE);
  return (
    <>
      <section className="overflow-x-clip bg-canary">
        <div className="wrap grid items-center gap-12 py-14 lg:grid-cols-2 lg:py-20">
          <div>
            <h1 className="display text-ink">Kachcha to pakka</h1>
            <p className="mt-5 max-w-[42ch] text-lead text-ink">A kachcha bill is a rough note. A pakka bill has your GSTIN, the tax and a number.</p>
          </div>
          <div aria-hidden="true" className="grid grid-cols-[4fr_5fr] items-center">
            <div className="relative z-10 -mr-8"><div style={{ transform: "rotate(-6deg)" }}><Chit /></div></div>
            <DocumentSheet view={view} />
          </div>
        </div>
      </section>
      <Leaf side title="Why we made it">
        <div className="prose text-lead">
          <p>Small businesses in India still write bills in a duplicate book, or fight a spreadsheet to add GST. Both work until a customer asks for a proper tax invoice, or the totals do not match.</p>
          <p>{brand.name} does that one job. You type what you sold. It works out the tax, numbers the bill and gives you a page you can print.</p>
          <p>The colours are borrowed from the bill book on the counter: white for the customer, pink for the transporter, yellow for you.</p>
        </div>
      </Leaf>
      <Leaf tone="bg-pink-pale" title="What we do not do">
        <ul className="grid border-t border-ink lg:grid-cols-3 lg:gap-x-10">
          {[
            ["File returns", "We are not a GST Suvidha Provider and have no link to the GST portal."],
            ["Give tax advice", "We do the arithmetic. Your accountant decides the rate and the treatment."],
            ["Hold your money", "Customers pay you directly. We never sit between you and a payment."],
          ].map(([name, line]) => <li key={name} className="border-b border-rule py-6"><h3 className="title">{name}</h3><p className="mt-2">{line}</p></li>)}
        </ul>
        <p className="mt-8 max-w-[60ch]">The free plan gives you {FREE_INVOICE_LIMIT} invoices every month, for as long as you like. Questions go to <Link href="/contact" className="prose-link">our contact page</Link>.</p>
      </Leaf>
      <ClosingStrip title="See what it does with one of your own bills." />
    </>
  );
}
