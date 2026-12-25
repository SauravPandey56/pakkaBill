import Link from "next/link";
import { FaqBrowser } from "@/components/marketing/faq-browser";
import { ClosingStrip, JsonLd } from "@/components/marketing/sections";
import { WhenReady } from "@/components/ui/when-ready";
import { FAQ } from "@/config/faq";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Questions about GST invoices, plans and PDFs",
  description: "How the free plan works, how CGST, SGST and IGST are chosen, which rates to use, and what happens when Premium ends.",
  path: "/faq",
});

export default function FaqPage() {
  return (
    <>
      <JsonLd data={{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQ.flatMap((group) => group.questions).map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }} />
      <section className="wrap pb-20 pt-14 lg:pb-28 lg:pt-20">
        <h1 className="display text-ink" style={{ fontSize: "clamp(2.75rem, 5vw + 0.75rem, 5.25rem)" }}>Straight answers</h1>
        <p className="mb-12 mt-4 text-lead">Something missing? <Link href="/contact" className="prose-link font-semibold">Write to us</Link>.</p>
        <WhenReady><FaqBrowser groups={FAQ} /></WhenReady>
      </section>
      <ClosingStrip title="The quickest answer is to make one and look at it." />
    </>
  );
}
