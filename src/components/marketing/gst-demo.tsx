"use client";

import { LazyMotion, MotionConfig, domAnimation, m } from "framer-motion";
import { useState } from "react";
import { NumberField, Segmented, SelectField } from "@/components/ui/field";
import { formatINR, parseDecimal } from "@/lib/money";
import { calculateGst, supplyTypeFor } from "@/modules/gst/engine";
import { GST_STATES, stateName, stateTaxLabel } from "@/modules/gst/states";

const RATES = [{ value: "5", label: "5%" }, { value: "18", label: "18%" }, { value: "40", label: "40%" }] as const;

export function GstDemo() {
  const [seller, setSeller] = useState("27");
  const [buyer, setBuyer] = useState("24");
  const [amount, setAmount] = useState("10000");
  const [rate, setRate] = useState<(typeof RATES)[number]["value"]>("18");
  const supplyType = supplyTypeFor(seller, buyer);
  const intra = supplyType === "INTRA";
  const { totals } = calculateGst({
    taxMode: "GST", supplyType, pricesIncludeTax: false, roundOff: false,
    lines: [{ quantity: "1", unitPrice: parseDecimal(amount, 2) === null ? "0" : amount, discountType: "PERCENT", discountValue: "0", gstRate: rate, treatment: "TAXABLE" }],
  });
  const states = GST_STATES.map(([code, name]) => <option key={code} value={code}>{name}</option>);
  const halfRate = Number(rate) / 2;
  const bar = "flex min-h-24 flex-col justify-center px-5 pt-1 text-paper";

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user" transition={{ type: "spring", stiffness: 260, damping: 28 }}>
        <div className="grid gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16">
          <div className="grid content-start gap-4 sm:grid-cols-2 lg:grid-cols-1">
            <SelectField label="You sell from" value={seller} onChange={(event) => setSeller(event.target.value)}>{states}</SelectField>
            <SelectField label="Place of supply" value={buyer} onChange={(event) => setBuyer(event.target.value)}>{states}</SelectField>
            <NumberField label="Price before GST (₹)" value={amount} maxLength={12} onChange={(event) => setAmount(event.target.value)} />
            <Segmented legend="GST rate" name="gst-demo-rate" value={rate} options={RATES} onChange={setRate} />
          </div>
          <div className="num min-w-0" aria-live="polite">
            <p className="title">{intra ? `Both in ${stateName(seller)}: two equal taxes` : `${stateName(seller)} to ${stateName(buyer)}: one tax`}</p>
            <div className="mt-5 grid grid-cols-2">
              {intra ? (
                <>
                  <m.div key="cgst" initial={{ x: 0 }} animate={{ x: -5 }} className={`${bar} bg-rose`}><span className="font-semibold">CGST {halfRate}%</span><span className="title text-paper">{formatINR(totals.cgst)}</span></m.div>
                  <m.div key="sgst" initial={{ x: 0 }} animate={{ x: 5 }} className={`${bar} bg-rose`}><span className="font-semibold">{stateTaxLabel(buyer)} {halfRate}%</span><span className="title text-paper">{formatINR(totals.sgst)}</span></m.div>
                </>
              ) : (
                <m.div key="igst" initial={{ scaleX: 1.02 }} animate={{ scaleX: 1 }} className={`${bar} col-span-2 bg-ink`}><span className="font-semibold">IGST {rate}%</span><span className="title text-paper">{formatINR(totals.igst)}</span></m.div>
              )}
            </div>
            <dl className="mt-6 grid grid-cols-[1fr_auto] gap-y-2 border-t border-ink pt-4 text-lead">
              <dt>Taxable value</dt><dd className="text-right">{formatINR(totals.taxable)}</dd>
              <dt>Total GST</dt><dd className="text-right">{formatINR(totals.tax)}</dd>
              <dt className="font-bold text-ink">Customer pays</dt><dd className="text-right font-bold text-ink">{formatINR(totals.grandTotal)}</dd>
            </dl>
          </div>
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}
