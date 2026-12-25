import { PlanCompare } from "@/components/marketing/plan-compare";
import { PriceScale } from "@/components/marketing/price-scale";
import { ClosingStrip, Leaf, PlanTicket, Questions } from "@/components/marketing/sections";
import { WhenReady } from "@/components/ui/when-ready";
import { FAQ } from "@/config/faq";
import { FREE_INVOICE_LIMIT, PREMIUM_PRICE_LABEL } from "@/config/plans";
import { pageMetadata } from "@/lib/site";
import { previewDocument } from "@/modules/documents/preview";
import { SAMPLE_INVOICE } from "@/modules/documents/sample";

export const metadata = pageMetadata({
  title: "Pricing: free for 5 invoices, Premium ₹249 a month",
  description: `${FREE_INVOICE_LIMIT} GST invoices a month free. ${PREMIUM_PRICE_LABEL} a month for unlimited invoices, no watermark, your logo and every template.`,
  path: "/pricing",
});

export default function PricingPage() {
  const { view } = previewDocument("INVOICE", SAMPLE_INVOICE);
  return (
    <>
      {/* The plans open the page: the ticket hangs over the edge of the yellow leaf. */}
      <section className="bg-linear-to-b from-canary from-60% to-paper to-60%">
        <div className="wrap pb-6 pt-12 lg:pt-16">
          <h1 className="display text-ink" style={{ fontSize: "clamp(2.75rem, 5vw + 0.75rem, 5.25rem)" }}>Free for five. {PREMIUM_PRICE_LABEL} for the rest.</h1>
          <p className="mb-9 mt-4 max-w-[52ch] text-lead text-ink">Nothing hidden. Start free and move up when you need to.</p>
          <PlanTicket heading="h2" />
        </div>
      </section>
      <section className="wrap py-14 lg:py-20"><h2 className="sr-only">What it costs for each invoice</h2><WhenReady><PriceScale /></WhenReady></section>
      <Leaf tone="bg-canvas" title="See the difference"><WhenReady><PlanCompare view={view} /></WhenReady></Leaf>
      <Leaf side title={FAQ[0]!.heading}><Questions questions={FAQ[0]!.questions} /></Leaf>
      <ClosingStrip title="Your first five invoices this month cost nothing." />
    </>
  );
}
