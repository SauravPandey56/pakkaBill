"use client";

import { useState } from "react";
import { Chips, MoneyField, NumberField, Segmented } from "@/components/ui/field";
import { formatINR, paiseToDecimal } from "@/lib/money";
import type { SupplyType } from "@/modules/gst/engine";
import { parseRate } from "@/modules/gst/rates";
import { gstOnAmount, parseAmount } from "@/modules/tools/calculators";
import { amountError, Answer, figure, percentLabel, ResultActions, ShareBar, Swatch, Ticket, useToolUse, type Share } from "./calculator-parts";

/** Today's main rates first; the withdrawn ones after them, explained in the hint. */
const RATES = [...["5", "18", "40", "0", "12", "28"].map((value) => ({ value, label: `${value}%` })), { value: "CUSTOM", label: "Another rate" }];

export function GstCalculator() {
  const [mode, setMode] = useState<"add" | "remove">("add");
  const [amount, setAmount] = useState("10000");
  const [rateChoice, setRateChoice] = useState("18");
  const [customRate, setCustomRate] = useState("3");
  const [supplyType, setSupplyType] = useState<SupplyType>("INTRA");
  useToolUse("gst-calculator", mode, amount, rateChoice, customRate, supplyType);

  const rate = rateChoice === "CUSTOM" ? customRate : rateChoice;
  const parsedRate = parseRate(rate);
  const paise = parseAmount(amount);
  const ready = paise !== null && parsedRate !== null;
  const includesGst = mode === "remove";
  const totals = gstOnAmount({ amount: ready ? paiseToDecimal(paise) : "0", rate: ready ? rate : "0", includesGst, supplyType });
  const half = percentLabel((parsedRate ?? 0n) / 2n);
  const shares: Share[] = [
    { label: "Price before GST", value: totals.taxable, tone: "bg-canary" },
    ...(supplyType === "INTRA"
      ? [{ label: `CGST ${half}`, value: totals.cgst, tone: "bg-pink" }, { label: `SGST ${half}`, value: totals.sgst, tone: "bg-rose" }]
      : [{ label: `IGST ${percentLabel(parsedRate ?? 0n)}`, value: totals.igst, tone: "bg-pink" }]),
  ];
  const sums = [{ label: "Total GST", value: totals.tax }, { label: "Price with GST", value: totals.grandTotal }];
  const rows = [...shares, ...sums].map(({ label, value }): [string, string] => [label, formatINR(value)]);
  const waiting = amount.trim() === "" ? "Enter a price to see its GST" : !ready && "Fix the marked field to see the answer";

  return (
    <Ticket className="grid lg:grid-cols-[5fr_7fr]">
      <div className="no-print grid content-start gap-6 p-5 sm:p-8 lg:p-10">
        <Segmented legend="What do you want to do?" name="gst-mode" value={mode} options={[{ value: "add", label: "Add GST" }, { value: "remove", label: "Take GST out" }]} onChange={setMode} />
        <MoneyField label={includesGst ? "Price with GST (₹)" : "Price before GST (₹)"} value={amount} maxLength={16} error={amountError(amount, paise)} onChange={(e) => setAmount(e.target.value)} />
        <div className="grid gap-4">
          <Chips legend="GST rate" name="gst-rate" value={rateChoice} options={RATES} onChange={setRateChoice} hint="12% and 28% are for bills from before 22 September 2025." />
          {rateChoice === "CUSTOM" && <NumberField label="Rate (%)" value={customRate} maxLength={6} error={parsedRate === null ? "Enter a rate from 0 to 100, with up to 2 decimals" : undefined} onChange={(e) => setCustomRate(e.target.value)} />}
        </div>
        <Segmented legend="Where is the buyer?" name="gst-supply" value={supplyType} options={[{ value: "INTRA", label: "Same state" }, { value: "INTER", label: "Another state" }]} onChange={setSupplyType} />
      </div>
      <div className="grid min-w-0 content-start gap-7 border-t-2 border-dashed border-ink p-5 sm:p-8 lg:border-l-2 lg:border-t-0 lg:p-10">
        <Answer label={includesGst ? "Price before GST" : "Price with GST"} value={formatINR(includesGst ? totals.taxable : totals.grandTotal)} waiting={waiting} />
        <div>
          <ShareBar shares={shares} total={totals.grandTotal} />
          <dl className="num mt-3">
            {shares.map((share) => <div key={share.label} className="flex items-center gap-3 border-b border-rule py-2.5"><Swatch tone={share.tone} /><dt>{share.label}</dt><dd className="ml-auto text-right font-semibold text-ink">{figure(ready, share.value)}</dd></div>)}
            {sums.map(({ label, value }, i) => <div key={label} className={`flex justify-between gap-4 py-2.5 ${i ? "border-t-[1.5px] border-ink font-bold text-ink" : ""}`}><dt>{label}</dt><dd className="text-right font-semibold text-ink">{figure(ready, value)}</dd></div>)}
          </dl>
        </div>
        <ResultActions ready={ready} rows={rows} item={{ unitPrice: ready ? paiseToDecimal(paise) : "", gstRate: rate }} draft={{ taxMode: "GST", pricesIncludeTax: includesGst }} />
      </div>
    </Ticket>
  );
}
