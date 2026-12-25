"use client";

import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from "framer-motion";
import { useState } from "react";
import { DocumentSheet, Watermark } from "@/components/invoice/document-sheet";
import { Segmented } from "@/components/ui/field";
import { FREE_INVOICE_LIMIT, PREMIUM_PRICE_LABEL } from "@/config/plans";
import type { DocumentView } from "@/modules/documents/view";

type Plan = "free" | "premium";
export const PLAN_ROWS: [feature: string, free: string, premium: string][] = [
  ["Invoices each month", String(FREE_INVOICE_LIMIT), "Unlimited"],
  ["PDF watermark", "Yes", "None"],
  ["Templates", "2", "5"],
  ["GST calculation", "Included", "Included"],
  ["Editing, search and history", "Included", "Included"],
  ["Your logo", "No", "Included"],
  ["Your brand colour", "No", "Included"],
  ["Price", "₹0", `${PREMIUM_PRICE_LABEL} a month`],
];

/** Switch plans and the same bill changes in front of you. */
export function PlanCompare({ view }: { view: DocumentView }) {
  const [plan, setPlan] = useState<Plan>("free");
  const premium = plan === "premium";
  const cell = (selected: boolean) => `num transition-colors duration-200 ${selected ? "bg-canary-pale font-semibold text-ink" : ""}`;
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user" transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}>
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
          <div className="relative mx-auto w-full max-w-[28rem]" style={{ perspective: "1200px" }}>
            <DocumentSheet view={view} templateKey={premium ? "band" : "classic"} brandColor={premium ? "#a92f52" : undefined} />
            <AnimatePresence initial={false}>
              {!premium && (
                <m.div key="film" className="sheet pointer-events-none absolute inset-0 shadow-none" style={{ background: "transparent" }}
                  initial={{ opacity: 0, x: "30%", rotateY: 30 }} animate={{ opacity: 1, x: 0, rotateY: 0 }} exit={{ opacity: 0, x: "45%", y: "-18%", rotateY: 45, rotateZ: 10 }}>
                  <div className="sheet-page"><Watermark /></div>
                </m.div>
              )}
            </AnimatePresence>
          </div>
          <div className="min-w-0">
            <Segmented legend="Show this bill on" name="compare-plan" value={plan} options={[{ value: "free", label: "Free" }, { value: "premium", label: "Premium" }]} onChange={setPlan} />
            <table className="table mt-6 text-base">
              <caption className="sr-only">Free and Premium compared</caption>
              <thead><tr><th scope="col">What you get</th><th scope="col" className={cell(!premium)}>Free</th><th scope="col" className={cell(premium)}>Premium</th></tr></thead>
              <tbody>{PLAN_ROWS.map(([feature, free, paid]) => <tr key={feature}><th scope="row" className="!whitespace-normal !border-b !border-rule !font-normal !text-body">{feature}</th><td className={cell(!premium)}>{free}</td><td className={cell(premium)}>{paid}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}
