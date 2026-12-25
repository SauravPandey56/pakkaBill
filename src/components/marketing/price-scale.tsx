"use client";

import { useState } from "react";
import { FREE_INVOICE_LIMIT, PREMIUM_PRICE_LABEL, PREMIUM_PRICE_PAISE } from "@/config/plans";
import { divRound, formatINR } from "@/lib/money";

/** What Premium costs for each invoice, at the visitor's own volume. */
export function PriceScale() {
  const [count, setCount] = useState(20);
  const free = count <= FREE_INVOICE_LIMIT;
  return (
    <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16">
      <div>
        <label htmlFor="volume" className="text-lead font-semibold text-ink">Invoices you make in a month: <span className="num font-extrabold">{count}</span></label>
        <input id="volume" type="range" min={1} max={100} value={count} onChange={(event) => setCount(Number(event.target.value))} className="slider mt-4" />
        <div aria-hidden="true" className="num relative h-6 text-sm text-muted"><span className="absolute left-0">1</span><span className="absolute" style={{ left: `${((FREE_INVOICE_LIMIT - 1) / 99) * 100}%` }}>{FREE_INVOICE_LIMIT}, free ends</span><span className="absolute right-0">100</span></div>
      </div>
      <div aria-live="polite" className="border-l-[3px] border-ink pl-6">
        <p className="figure figure-lead num">{free ? "₹0" : formatINR(divRound(BigInt(PREMIUM_PRICE_PAISE), BigInt(count)))}</p>
        <p className="mt-2 max-w-[34ch]">{free ? "The Free plan covers you." : `an invoice, with Premium at ${PREMIUM_PRICE_LABEL} a month.`}</p>
      </div>
    </div>
  );
}
