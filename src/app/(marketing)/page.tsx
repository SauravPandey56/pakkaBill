import type { Metadata } from "next";
import Link from "next/link";
import { CopiesTile, NumbersTile, OwedTile, WordsTile } from "@/components/marketing/bento";
import { GstDemo } from "@/components/marketing/gst-demo";
import { LiveDemo } from "@/components/marketing/live-demo";
import { PlanCompare } from "@/components/marketing/plan-compare";
import { FinalCall, JsonLd, Leaf, NEW_INVOICE_PATH, PlanTicket, Questions, ToolIndex } from "@/components/marketing/sections";
import { ScrollStory } from "@/components/motion/scroll-story";
import { HeroVisual } from "@/components/three/hero-visual";
import { AppLink } from "@/components/ui/app-link";
import { buttonClass } from "@/components/ui/button";
import { WhenReady } from "@/components/ui/when-ready";
import { brand } from "@/config/brand";
import { HOME_FAQ } from "@/config/faq";
import { FREE_INVOICE_LIMIT } from "@/config/plans";
import { pageMetadata, siteUrl } from "@/lib/site";
import { previewDocument } from "@/modules/documents/preview";
import { SAMPLE_INVOICE } from "@/modules/documents/sample";

export const metadata: Metadata = {
  ...pageMetadata({ title: `Free GST invoice generator for India | ${brand.name}`, description: brand.description, path: "/" }),
  title: { absolute: `Free GST invoice generator for India | ${brand.name}` },
};

const STEPS = [
  ["Fill in your business", "Once. It is on every invoice after that."],
  ["Add the customer and items", "Watch the bill and the GST build as you type."],
  ["Download or print", "One A4 PDF, ready to send."],
] as const;

export default function HomePage() {
  const { view } = previewDocument("INVOICE", SAMPLE_INVOICE);
  return (
    <>
      <JsonLd data={{
        "@context": "https://schema.org", "@type": "SoftwareApplication", name: brand.name, url: siteUrl, description: brand.description, applicationCategory: "BusinessApplication", operatingSystem: "Web",
        offers: [{ "@type": "Offer", name: "Free", price: "0", priceCurrency: "INR" }, { "@type": "Offer", name: "Premium, per month", price: "249", priceCurrency: "INR" }],
      }} />

      <section className="tear overflow-x-clip bg-canary">
        <div className="wrap grid items-center gap-6 py-12 lg:min-h-[min(calc(100svh-4rem),54rem)] lg:grid-cols-2 lg:py-8">
          <div className="relative z-10">
            <h1 className="display text-ink">Make every<br /> bill a<br /> pakka bill.</h1>
            <p className="mt-6 max-w-[34ch] text-lead text-ink">GST invoices with the tax worked out and a print-ready PDF.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <AppLink href={NEW_INVOICE_PATH} className={buttonClass({ size: "lg" })}>Make a free invoice</AppLink>
              <Link href="/gst-calculator" className={`${buttonClass({ variant: "quiet", size: "lg" })} border-ink hover:bg-canary-pale`}>Work out GST</Link>
            </div>
            <p className="mt-4 text-sm text-ink">{FREE_INVOICE_LIMIT} invoices a month, free. No card needed.</p>
          </div>
          <div className="h-[26rem] sm:h-[34rem] lg:h-[min(calc(100svh-7rem),46rem)]"><HeroVisual view={view} /></div>
        </div>
      </section>

      <ScrollStory view={view} />

      <Leaf tone="bg-canvas" title={<>Change something.<br />The bill keeps up.</>} intro="This is the real calculator and the real page, filled with a made-up sale."><WhenReady><LiveDemo /></WhenReady></Leaf>
      <Leaf tone="bg-pink-pale" title={<>Two states, one tax.<br />One state, two.</>}><GstDemo /></Leaf>
      <Leaf title="The small things a bill needs">
        <WhenReady>
          <div className="grid gap-5 lg:grid-cols-12">
            <OwedTile className="lg:col-span-7" /><WordsTile className="lg:col-span-5" />
            <NumbersTile className="lg:col-span-5" /><CopiesTile className="lg:col-span-7" />
          </div>
        </WhenReady>
        <p className="mt-8"><Link href="/features" className="prose-link font-semibold">All features</Link></p>
      </Leaf>
      <Leaf side tone="bg-canary-pale" title="Three steps to a finished bill">
        <ol className="border-t border-ink">
          {STEPS.map(([name, line], i) => (
            <li key={name} className="flex items-baseline gap-6 border-b border-ink py-7 sm:gap-10">
              <span aria-hidden="true" className="num w-[1ch] text-display font-extrabold leading-none text-ink" style={{ fontStretch: "78%" }}>{i + 1}</span>
              <div><h3 className="title">{name}</h3><p className="mt-1 text-lead">{line}</p></div>
            </li>
          ))}
        </ol>
      </Leaf>
      <Leaf id="tools" tone="bg-canvas" title="Eight tools, no sign-in"><ToolIndex /></Leaf>
      <Leaf title="The same bill, Free and Premium"><PlanCompare view={view} /></Leaf>
      <Leaf id="pricing" tone="bg-pink-pale" title="Pay when five is not enough"><PlanTicket /></Leaf>
      <Leaf side title="Asked before signing up">
        <Questions questions={HOME_FAQ} />
        <p className="mt-6"><Link href="/faq" className="prose-link font-semibold">All questions</Link></p>
      </Leaf>
      <FinalCall />
    </>
  );
}
