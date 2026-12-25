import Link from "next/link";
import type { ReactNode } from "react";
import { JsonLd, NEW_INVOICE_PATH, Questions } from "@/components/marketing/sections";
import { AppLink } from "@/components/ui/app-link";
import { buttonClass } from "@/components/ui/button";
import { WhenReady } from "@/components/ui/when-ready";
import { brand } from "@/config/brand";
import type { Question } from "@/config/faq";
import { FREE_INVOICE_LIMIT } from "@/config/plans";
import { toolBySlug, type ToolSlug } from "@/config/tools";
import { siteUrl } from "@/lib/site";

interface Props {
  slug: ToolSlug;
  title: string;
  intro: string;
  tool: ReactNode;
  guide: { title: string; body: ReactNode };
  questions: Question[];
  /** Three tools a person using this one is likely to need next. */
  related: ToolSlug[];
  /** The tool is one ticket that rises into the yellow header. */
  raised?: boolean;
}

/** Reading matter under the tool: the heading on the left, the text on the right. */
const Aside = ({ title, tone, children }: { title: string; tone: string; children: ReactNode }) => (
  <section className={`no-print tear py-16 lg:py-24 ${tone}`}>
    <div className="wrap grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16"><h2 className="section-head">{title}</h2><div className="min-w-0">{children}</div></div>
  </section>
);

/** One layout for every tool: the tool first, then how it works, then where to go next. */
export function ToolPage({ slug, title, intro, tool, guide, questions, related, raised = false }: Props) {
  const url = `${siteUrl}/${slug}`;
  return (
    <>
      <JsonLd data={{
        "@context": "https://schema.org",
        "@graph": [
          { "@type": "WebApplication", name: toolBySlug(slug).name, url, description: intro, applicationCategory: "BusinessApplication", operatingSystem: "Any", offers: { "@type": "Offer", price: "0", priceCurrency: "INR" }, publisher: { "@type": "Organization", name: brand.name, url: siteUrl } },
          { "@type": "FAQPage", mainEntity: questions.map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
        ],
      }} />
      <section className={`tear bg-canary ${raised ? "" : "no-print"}`}>
        <div className={`wrap pt-7 lg:pt-10 ${raised ? "pb-24 print:pb-4" : "pb-7 lg:pb-9"}`}>
          <h1 className="section-head">{title}</h1>
          <p className="no-print mt-2 max-w-[68ch] text-lead text-ink">{intro}</p>
        </div>
      </section>
      <section aria-label={toolBySlug(slug).name} className={`wrap ${raised ? "-mt-16 pb-16 lg:pb-24 print:mt-4" : "py-10 lg:py-12"}`}><WhenReady>{tool}</WhenReady></section>
      <Aside tone="bg-leaf" title={guide.title}><div className="prose">{guide.body}</div></Aside>
      <Aside tone="bg-paper" title="Common questions"><Questions questions={questions} /></Aside>
      <section className="no-print tear bg-pink-pale py-20">
        <div className="wrap grid gap-12 lg:grid-cols-2 lg:gap-16">
          <div>
            <h2 className="section-head">Next, the invoice</h2>
            <p className="mt-4 max-w-[44ch] text-lead">Make a full GST invoice, save it and find it again. {FREE_INVOICE_LIMIT} a month are free.</p>
            <AppLink href={NEW_INVOICE_PATH} className={`${buttonClass({ size: "lg" })} mt-7`}>Make an invoice</AppLink>
          </div>
          <div>
            <h3 className="title">Other free tools</h3>
            <ul className="mt-3 border-t border-ink">
              {related.map((other) => <li key={other} className="border-b border-ink/20"><Link href={`/${other}`} className="block py-4 hover:bg-pink/40"><span className="font-semibold text-ink underline">{toolBySlug(other).name}</span><span className="block text-sm">{toolBySlug(other).line}</span></Link></li>)}
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}
