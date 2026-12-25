import Link from "next/link";
import { CopiesTile, DetailsTile, InclusiveTile, NumbersTile, OwedTile, WordsTile } from "@/components/marketing/bento";
import { FinalCall, NEW_INVOICE_PATH } from "@/components/marketing/sections";
import { TemplateGallery } from "@/components/marketing/template-gallery";
import { AppLink } from "@/components/ui/app-link";
import { buttonClass } from "@/components/ui/button";
import { WhenReady } from "@/components/ui/when-ready";
import { pageMetadata } from "@/lib/site";
import { previewDocument } from "@/modules/documents/preview";
import { SAMPLE_INVOICE } from "@/modules/documents/sample";

export const metadata = pageMetadata({
  title: "Features: GST invoices, PDFs and templates",
  description: "GST calculation, invoice numbering, five templates, A4 PDFs, three-copy printing, quotations and receipts for Indian businesses.",
  path: "/features",
});

const GROUPS = [
  {
    title: "Making the bill",
    rows: [
      ["Live page", "The A4 page builds beside the form as you type."],
      ["Customer details", "Pick a past customer and their address and GSTIN fill in."],
      ["Line items", "HSN or SAC code, unit, quantity, price and discount for up to 100 lines."],
      ["Quotation to invoice", "Turn a quotation into an invoice without typing it again."],
      ["Print or download", "Send the PDF, or print it straight from the editor."],
    ],
  },
  {
    title: "Getting the tax right",
    rows: [
      ["CGST, SGST and IGST", "Chosen from your state and the place of supply."],
      ["Rates", "0, 5, 18 and 40 percent, older 12 and 28 percent, or a rate you type."],
      ["Exports and exempt goods", "Zero-rated, nil-rated and exempt lines, with the right document title."],
      ["Rounding", "Each line is rounded to the paisa, so the columns always add up."],
      ["GSTIN check", "The format and the check digit are tested before you save."],
    ],
  },
  {
    title: "Keeping track",
    rows: [
      ["Search and filters", "Find a bill by customer, number, status or date."],
      ["Reports for any dates", "Sales, collections, GST and top customers, by month or by day."],
      ["Your account only", "Every request for an invoice is checked against its owner."],
    ],
  },
] as const;

export default function FeaturesPage() {
  const { view } = previewDocument("INVOICE", SAMPLE_INVOICE);
  const tiles = [
    <><DetailsTile key="details" seller={view.seller} className="lg:col-span-5" /><CopiesTile key="copies" className="lg:col-span-7" /></>,
    <><InclusiveTile key="inclusive" className="lg:col-span-7" /><WordsTile key="words" className="lg:col-span-5" /></>,
    <><NumbersTile key="numbers" className="lg:col-span-5" /><OwedTile key="owed" className="lg:col-span-7" /></>,
  ];
  return (
    <>
      <section className="wrap grid items-end gap-10 pb-16 pt-14 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16 lg:pb-20 lg:pt-20">
        <div>
          <h1 className="display text-ink" style={{ fontSize: "clamp(3rem, 5.6vw + 0.75rem, 6rem)" }}>Everything a GST bill needs</h1>
          <p className="mt-5 max-w-[46ch] text-lead">Built for shops, freelancers and small firms that charge GST.</p>
          <AppLink href={NEW_INVOICE_PATH} className={`${buttonClass({ size: "lg" })} mt-7`}>Make a free invoice</AppLink>
        </div>
        <nav aria-label="On this page">
          <ol className="border-t border-ink">
            {[...GROUPS.map((group) => group.title), "Five templates"].map((title, i) => <li key={title} className="border-b border-rule"><a href={`#part-${i + 1}`} className="group flex items-baseline justify-between py-3.5 font-semibold text-ink hover:bg-canary-pale"><span>{title}</span><span className="num text-muted">{i + 1}</span></a></li>)}
          </ol>
        </nav>
      </section>
      <WhenReady>
        {GROUPS.map((group, i) => (
          <section key={group.title} id={`part-${i + 1}`} className={`py-16 lg:py-24 ${i === 1 ? "bg-canvas" : ""}`}>
            <div className="wrap">
              <h2 className="section-head">{group.title}</h2>
              <div className="mt-8 grid gap-5 lg:mt-10 lg:grid-cols-12">{tiles[i]}</div>
              <dl className="mt-10 grid gap-x-12 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
                {group.rows.map(([name, line]) => <div key={name}><dt className="font-semibold text-ink">{name}</dt><dd className="mt-1">{line}</dd></div>)}
              </dl>
            </div>
          </section>
        ))}
        <section id="part-4" className="border-t border-rule py-16 lg:py-24">
          <div className="wrap">
            <h2 className="section-head">Five templates</h2>
            <p className="mb-10 mt-4 max-w-[52ch] text-lead">Classic and Compact are free. The other three come with Premium, along with your logo and colour. <Link href="/pricing" className="prose-link">See the plans</Link></p>
            <TemplateGallery view={view} />
          </div>
        </section>
      </WhenReady>
      <FinalCall />
    </>
  );
}
