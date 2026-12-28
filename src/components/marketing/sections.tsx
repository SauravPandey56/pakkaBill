import Link from "next/link";
import type { ReactNode } from "react";
import { AppLink } from "@/components/ui/app-link";
import { buttonClass } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icons";
import { FREE_INVOICE_LIMIT, PREMIUM_PRICE_LABEL } from "@/config/plans";
import type { Question } from "@/config/faq";
import { TOOLS, type ToolSlug } from "@/config/tools";
import { StartBill } from "./start-bill";
import { PricingViewed, UpgradeLink } from "./tracked";

export const NEW_INVOICE_PATH = "/dashboard/invoices/new";

/** One leaf of the bill book. The torn edge belongs to the leaf above it. `side` keeps the heading beside the content, in view while it scrolls. */
export function Leaf({ id, title, intro, tone = "bg-paper", side = false, children }: { id?: string; title: ReactNode; intro?: string; tone?: string; side?: boolean; children: ReactNode }) {
  return (
    <section id={id} className={`tear py-20 lg:py-28 ${tone}`}>
      <div className={`wrap ${side ? "grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16" : ""}`}>
        <div className={side ? "lg:sticky lg:top-28 lg:self-start" : ""}>
          <h2 className="section-head max-w-[24ch]">{title}</h2>
          {intro && <p className="mt-4 max-w-[52ch] text-lead">{intro}</p>}
        </div>
        <div className={side ? "min-w-0" : "mt-10 lg:mt-14"}>{children}</div>
      </div>
    </section>
  );
}

const POINTS = {
  free: [`${FREE_INVOICE_LIMIT} invoices a month`, "GST worked out on every one", "2 templates", "PDF and print, with a watermark"],
  premium: ["Unlimited invoices", "No watermark", "Your logo and brand colour", "All 5 templates"],
};

const Points = ({ items }: { items: string[] }) => (
  <ul className="mt-6 grid gap-2">{items.map((item) => <li key={item} className="flex items-start gap-2.5"><Icon name="check" className="mt-0.5 size-5 text-rose" />{item}</li>)}</ul>
);

/** Two halves of one ticket, parted by a perforation. */
export function PlanTicket({ heading: Heading = "h3" }: { heading?: "h2" | "h3" }) {
  return (
    <div className="grid rounded-leaf border-[1.5px] border-ink bg-sheet lg:grid-cols-[5fr_7fr]">
      <PricingViewed />
      <div className="col-start-1 flex flex-col p-6 sm:p-10">
        <Heading className="title">Free</Heading>
        <p className="num mt-2 text-section font-extrabold leading-none text-ink" style={{ fontStretch: "80%" }}>₹0</p>
        <Points items={POINTS.free} />
        <AppLink href={NEW_INVOICE_PATH} className={`${buttonClass({ variant: "quiet", size: "lg" })} mt-8 self-start lg:mt-auto`}>Start free</AppLink>
      </div>
      <div className="flex flex-col border-t-2 border-dashed border-ink p-6 sm:p-10 lg:border-l-2 lg:border-t-0">
        <Heading className="title">Premium</Heading>
        <p className="num mt-2 font-extrabold leading-none text-ink" style={{ fontStretch: "80%" }}><span className="text-display">{PREMIUM_PRICE_LABEL}</span> <span className="text-title">a month</span></p>
        <Points items={POINTS.premium} />
        <p className="mt-8 text-sm text-muted">Paid through Razorpay. Cancel in your dashboard at any time.</p>
        <UpgradeLink location="pricing" href="/dashboard/billing" className={`${buttonClass({ size: "lg" })} mt-4 self-start`}>Get Premium</UpgradeLink>
      </div>
    </div>
  );
}

export function Questions({ questions }: { questions: Question[] }) {
  return (
    <div className="border-t border-ink">
      {questions.map(({ q, a }) => (
        <details key={q} className="group border-b border-rule">
          <summary className="flex min-h-14 list-none items-center justify-between gap-4 py-3 text-lead font-semibold text-ink [&::-webkit-details-marker]:hidden">
            {q}<Icon name="chevron" className="size-5 transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <p className="max-w-[65ch] pb-6">{a}</p>
        </details>
      ))}
    </div>
  );
}

const TOOL_GROUPS: { title: string; line: string; tools: [ToolSlug, IconName][] }[] = [
  { title: "Make a document", line: "Fill it in, see the page, download the PDF.", tools: [["quotation-generator", "tag"], ["receipt-generator", "stamp"], ["proforma-invoice-generator", "invoice"], ["delivery-challan-generator", "truck"]] },
  { title: "Work something out", line: "The answer moves as you type.", tools: [["gst-calculator", "chart"], ["profit-margin-calculator", "up"], ["discount-calculator", "down"], ["invoice-number-generator", "loop"]] },
];

export function ToolIndex() {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {TOOL_GROUPS.map((group) => (
        <div key={group.title} className="card p-3 sm:p-4">
          <div className="px-3 pb-3 pt-3"><h3 className="title">{group.title}</h3><p>{group.line}</p></div>
          <ul>
            {group.tools.map(([slug, icon]) => {
              const tool = TOOLS.find((entry) => entry.slug === slug)!;
              return (
                <li key={slug} className="border-t border-rule">
                  <Link href={`/${slug}`} className="group flex items-center gap-4 rounded-control px-3 py-4 transition-colors hover:bg-canary-pale focus-visible:bg-canary-pale">
                    <Icon name={icon} className="size-6 text-ink" />
                    <span className="min-w-0"><span className="block font-semibold text-ink group-hover:underline">{tool.name}</span><span className="block text-sm">{tool.line}</span></span>
                    <Icon name="chevron" className="ml-auto size-5 -rotate-90 text-muted transition-transform group-hover:translate-x-1" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function FinalCall() {
  return (
    <section className="tear bg-canary py-20 lg:py-28">
      <div className="wrap grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
        <div>
          <h2 className="display text-ink" style={{ fontSize: "clamp(2.75rem, 5.4vw + 0.75rem, 6rem)" }}>Send your next bill pakka.</h2>
          <p className="mt-5 max-w-[36ch] text-lead text-ink">Start it here. It will be waiting in the editor.</p>
        </div>
        <StartBill />
      </div>
    </section>
  );
}

/** A shorter ending for the pages people read rather than try. */
export const ClosingStrip = ({ title, action = "Make a free invoice" }: { title: string; action?: string }) => (
  <section className="tear bg-canary py-12 lg:py-16">
    <div className="wrap flex flex-wrap items-center justify-between gap-x-10 gap-y-6">
      <h2 className="title">{title}</h2>
      <AppLink href={NEW_INVOICE_PATH} className={buttonClass({ size: "lg" })}>{action}</AppLink>
    </div>
  </section>
);

/** Structured data for search engines. "<" is escaped so the text cannot close the tag. */
export const JsonLd = ({ data }: { data: object }) => (
  <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />
);
