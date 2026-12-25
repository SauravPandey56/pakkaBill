"use client";

import { useState } from "react";
import { MoneyField, NumberField, Segmented } from "@/components/ui/field";
import { formatINR, paiseToDecimal } from "@/lib/money";
import { marginOf, parseAmount, parsePercent, priceForMargin, priceForMarkup } from "@/modules/tools/calculators";
import { amountError, Answer, figure, percentLabel, ResultActions, ShareBar, Swatch, Ticket, useToolUse, type Share } from "./calculator-parts";

type Mode = "price" | "margin" | "markup";

/** Margins in the ready reckoner, scaled by 100. */
const RECKONER = [1000n, 1500n, 2000n, 2500n, 3000n, 4000n, 5000n];

export function MarginCalculator() {
  const [mode, setMode] = useState<Mode>("price");
  const [cost, setCost] = useState("800");
  const [price, setPrice] = useState("1000");
  const [percent, setPercent] = useState("25");
  useToolUse("profit-margin-calculator", mode, cost, price, percent);

  const costPaise = parseAmount(cost);
  const pricePaise = parseAmount(price);
  // A margin has to stay under 100%. A markup can go well past it.
  const scaled = parsePercent(percent, mode === "margin" ? 99 : 1000);
  const base = costPaise ?? 0n;
  const ready = costPaise !== null && (mode === "price" ? pricePaise : scaled) !== null;
  const result = !ready ? marginOf(0n, 0n) : mode === "price" ? marginOf(base, pricePaise!) : mode === "margin" ? priceForMargin(base, scaled!) : priceForMarkup(base, scaled!);
  const loss = result.profit < 0n;
  const gap = loss ? -result.profit : result.profit;
  const waiting = [cost, mode === "price" ? price : percent].some((value) => value.trim() === "") ? "Fill in both boxes to see the answer" : !ready && "Fix the marked field to see the answer";
  const rows: [string, string][] = [
    ["Cost", formatINR(result.cost)], ["Selling price", formatINR(result.price)], [loss ? "Loss" : "Profit", formatINR(gap)],
    ["Margin (share of the price)", percentLabel(result.margin)], ["Markup (share of the cost)", percentLabel(result.markup)],
  ];
  // At a loss the price no longer covers the cost, so the bar is as long as the cost.
  const shares: Share[] = loss
    ? [{ label: "The price brings back", value: result.price, tone: "bg-leaf" }, { label: "You lose", value: gap, tone: "bg-error" }]
    : [{ label: "Goes to cost", value: result.cost, tone: "bg-leaf" }, { label: "You keep", value: gap, tone: "bg-canary" }];

  return (
    <Ticket>
      <div className="no-print grid items-start gap-6 p-5 sm:p-8 lg:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] lg:gap-8 lg:p-10">
        <Segmented stack legend="What do you know?" name="margin-mode" value={mode} onChange={setMode} options={[{ value: "price", label: "Cost and price" }, { value: "margin", label: "Cost and margin" }, { value: "markup", label: "Cost and markup" }]} />
        <MoneyField label="Cost (₹)" value={cost} maxLength={16} hint="What it costs you, without GST you can claim back." error={amountError(cost, costPaise)} onChange={(e) => setCost(e.target.value)} />
        {mode === "price"
          ? <MoneyField label="Selling price (₹)" value={price} maxLength={16} hint="Before GST." error={amountError(price, pricePaise)} onChange={(e) => setPrice(e.target.value)} />
          : <NumberField large label={mode === "margin" ? "Margin you want (%)" : "Markup you want (%)"} hint={mode === "margin" ? "Profit as a share of the price." : "Profit as a share of the cost."} value={percent} maxLength={7} error={scaled === null && percent.trim() ? (mode === "margin" ? "Enter a margin from 0 to 99" : "Enter a markup from 0 to 1000") : undefined} onChange={(e) => setPercent(e.target.value)} />}
      </div>

      <div className="border-t-2 border-dashed border-ink p-5 sm:p-8 lg:p-10">
        <div className="grid items-end gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
          <Answer label={mode === "price" ? (loss ? "You lose on each sale" : "Your profit margin") : "Sell it for"} value={mode !== "price" ? formatINR(result.price) : loss ? formatINR(gap) : percentLabel(result.margin)} waiting={waiting} />
          <dl className="num flex flex-wrap gap-x-10 gap-y-3">
            {rows.slice(2).filter((_, i) => mode !== "price" || i !== (loss ? 0 : 1)).map(([label, value]) => <div key={label}><dt className="text-sm">{label}</dt><dd className="title text-ink">{ready ? value : "\u00a0"}</dd></div>)}
          </dl>
        </div>
        <ShareBar className="mt-7 h-20" shares={shares} total={loss ? result.cost : result.price} />
        <ul className="num mt-3 flex flex-wrap justify-between gap-x-8 gap-y-1">
          {shares.map((share) => <li key={share.label} className="flex items-center gap-2.5"><Swatch tone={share.tone} />{share.label} <strong className="text-ink">{figure(ready, share.value)}</strong></li>)}
        </ul>
        <div className="mt-7"><ResultActions ready={ready && !loss} rows={rows} item={{ unitPrice: paiseToDecimal(result.price) }} /></div>
      </div>

      {costPaise !== null && costPaise > 0n && (
        <div className="border-t border-rule bg-leaf p-5 sm:p-8 lg:p-10">
          <h2 className="title">Prices for a cost of {formatINR(costPaise, { trimPaise: true })}</h2>
          <table className="table num mt-4">
            <thead><tr><th scope="col">Margin</th><th scope="col" className="max-sm:hidden">Markup</th><th scope="col" className="text-right!">Profit</th><th scope="col" className="text-right!">Sell at</th></tr></thead>
            <tbody>
              {RECKONER.map((margin) => {
                const row = priceForMargin(costPaise, margin);
                const current = ready && result.margin === margin;
                return (
                  <tr key={String(margin)} aria-current={current || undefined} className={current ? "bg-canary font-semibold text-ink" : ""}>
                    <td>{percentLabel(margin)}</td><td className="max-sm:hidden">{percentLabel(row.markup)}</td><td className="text-right">{formatINR(row.profit)}</td><td className="text-right font-semibold text-ink">{formatINR(row.price)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Ticket>
  );
}
