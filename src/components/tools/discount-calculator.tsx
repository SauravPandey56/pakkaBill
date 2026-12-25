"use client";

import { useState } from "react";
import { MoneyField, NumberField, Segmented } from "@/components/ui/field";
import { formatINR, paiseToDecimal } from "@/lib/money";
import { applyDiscounts, discountBetween, parseAmount, parsePercent } from "@/modules/tools/calculators";
import { amountError, Answer, figure, percentLabel, ResultActions, ShareBar, Ticket, useToolUse } from "./calculator-parts";

const percentError = (typed: string, scaled: bigint | null) => (scaled === null && typed.trim() ? "Enter a discount from 0 to 100" : undefined);

export function DiscountCalculator() {
  const [mode, setMode] = useState<"final" | "percent">("final");
  const [price, setPrice] = useState("2500");
  const [first, setFirst] = useState("20");
  const [second, setSecond] = useState("");
  const [sale, setSale] = useState("1999");
  useToolUse("discount-calculator", mode, price, first, second, sale);

  const pricePaise = parseAmount(price);
  const salePaise = parseAmount(sale);
  const one = parsePercent(first);
  const two = second.trim() === "" ? 0n : parsePercent(second);
  const base = pricePaise ?? 0n;
  const saleError = amountError(sale, salePaise) ?? (pricePaise !== null && salePaise !== null && salePaise > base ? "The sale price is above the original price" : undefined);
  const ready = pricePaise !== null && (mode === "final" ? one !== null && two !== null : salePaise !== null && !saleError);
  const blank = [price, mode === "final" ? first : sale].some((value) => value.trim() === "");
  const waiting = blank ? "Fill in both boxes to see the price" : !ready && "Fix the marked field to see the answer";

  const result = !ready ? applyDiscounts(0n, []) : mode === "final" ? applyDiscounts(base, [one!, two!]) : discountBetween(base, salePaise!);
  const afterFirst = ready && mode === "final" && two! > 0n ? applyDiscounts(base, [one!]) : null;
  const rows: [string, string][] = [["Original price", formatINR(result.price)], ["Customer saves", formatINR(result.saved)], ["Discount overall", percentLabel(result.percent)], ["Customer pays", formatINR(result.final)]];
  const steps = [
    { label: "Original price", left: result.price, cut: 0n },
    ...(afterFirst ? [{ label: `After ${percentLabel(one)} off`, left: afterFirst.final, cut: afterFirst.saved }] : []),
    { label: afterFirst ? `After ${percentLabel(two)} more` : (ready ? `After ${percentLabel(result.percent)} off` : "After the discount"), left: result.final, cut: afterFirst ? afterFirst.final - result.final : result.saved },
  ];

  return (
    <Ticket className="grid lg:grid-cols-[7fr_5fr]">
      <div className="min-w-0 p-5 pb-2 sm:p-8 lg:p-10 lg:pb-4">
        <div className="price-tag">
          <div className="price-tag-face">
            <Answer label={mode === "final" ? "Customer pays" : "The discount is"} value={mode === "final" ? formatINR(result.final) : percentLabel(result.percent)} waiting={waiting} />
            <p className="num mt-3 text-ink">{waiting ? "\u00a0" : mode === "final" ? <><s>{formatINR(result.price)}</s> less {percentLabel(result.percent)}</> : <>{formatINR(result.price)} down to {formatINR(result.final)}</>}</p>
          </div>
        </div>
      </div>
      <div className="no-print grid content-start gap-6 p-5 sm:p-8 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:border-l-2 lg:border-dashed lg:border-ink lg:p-10">
        <Segmented legend="What do you want to find?" name="discount-mode" value={mode} onChange={setMode} options={[{ value: "final", label: "Final price" }, { value: "percent", label: "Discount %" }]} />
        <MoneyField label="Original price (₹)" value={price} maxLength={16} error={amountError(price, pricePaise)} onChange={(e) => setPrice(e.target.value)} />
        {mode === "final" ? <>
          <div>
            <NumberField label="Discount (%)" value={first} maxLength={6} error={percentError(first, one)} onChange={(e) => setFirst(e.target.value)} />
            <input type="range" className="slider -mb-2 mt-1" aria-label="Slide to set the discount" min={0} max={100} value={Number(one ?? 0n) / 100} onChange={(e) => setFirst(e.target.value)} />
          </div>
          <NumberField label="Then a second discount (%)" value={second} maxLength={6} hint="Optional. Taken from the price left after the first." error={percentError(second, two)} onChange={(e) => setSecond(e.target.value)} />
        </> : <MoneyField label="Sale price (₹)" value={sale} maxLength={16} error={saleError} onChange={(e) => setSale(e.target.value)} />}
      </div>
      <div className="min-w-0 border-t border-rule p-5 sm:p-8 lg:border-0 lg:p-10 lg:pt-4">
        <ol className="num grid gap-4">
          {steps.map((step) => (
            <li key={step.label}>
              <p className="mb-1 flex justify-between gap-4"><span>{step.label}</span><span className="font-semibold text-ink">{figure(ready, step.left)}</span></p>
              <ShareBar className="h-4" total={result.price} shares={[{ label: "left", value: step.left, tone: "bg-canary" }, { label: "cut", value: step.cut, tone: "bg-pink" }]} />
            </li>
          ))}
        </ol>
        <p className="num mt-5 mb-7 flex justify-between gap-4 border-t-[1.5px] border-ink pt-2.5 font-bold text-ink"><span>Customer saves</span><span>{figure(ready, result.saved)}</span></p>
        <ResultActions ready={ready} rows={rows} item={{ unitPrice: paiseToDecimal(result.price), discountType: "AMOUNT", discountValue: paiseToDecimal(result.saved) }} />
      </div>
    </Ticket>
  );
}
