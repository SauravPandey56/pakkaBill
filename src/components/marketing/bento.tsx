"use client";

import { useState, type ReactNode } from "react";
import { SplitBar } from "@/components/charts/split-bar";
import { NumberField, Segmented } from "@/components/ui/field";
import { Icon } from "@/components/ui/icons";
import { amountInWords, formatINR, parseDecimal } from "@/lib/money";
import type { DocumentView } from "@/modules/documents/view";
import { calculateGst } from "@/modules/gst/engine";

/** One feature shown working. The picture is the product's own part, not a drawing of one. */
function Tile({ title, line, className = "", children }: { title: string; line: string; className?: string; children: ReactNode }) {
  return (
    <section className={`flex min-w-0 flex-col gap-6 rounded-card p-6 sm:p-8 ${className}`}>
      <div><h3 className="title">{title}</h3><p className="mt-1.5 max-w-[46ch]">{line}</p></div>
      <div className="mt-auto min-w-0">{children}</div>
    </section>
  );
}

export const OwedTile = ({ className }: { className?: string }) => (
  <Tile title="Know who still owes you" line="Every bill is paid, not due yet or overdue, and the dashboard adds them up." className={`card ${className}`}>
    <p className="figure figure-lead num mb-5">₹1,86,400</p>
    <SplitBar label="Example of unpaid invoices" parts={[
      { name: "Overdue", value: 42_600, label: "₹42,600", note: "3 invoices", tone: "bad" },
      { name: "Not due yet", value: 143_800, label: "₹1,43,800", note: "9 invoices", tone: "carbon" },
    ]} />
    <p className="mt-4 text-sm text-muted">Example figures.</p>
  </Tile>
);

export function WordsTile({ className }: { className?: string }) {
  const [typed, setTyped] = useState("125000.50");
  const paise = parseDecimal(typed, 2);
  return (
    <Tile title="The amount in words" line="In lakh and crore, the way a cheque is written. Try one." className={`on-ink bg-ink text-on-ink [&_h3]:text-paper ${className}`}>
      <p aria-live="polite" className="mb-6 min-h-[5.5rem] text-lead font-semibold leading-snug text-canary">{paise === null ? "Type an amount such as 1500.50" : amountInWords(paise)}</p>
      <div className="max-w-60 [&_label]:text-paper"><NumberField label="Any amount (₹)" value={typed} maxLength={14} onChange={(event) => setTyped(event.target.value)} /></div>
    </Tile>
  );
}

export function NumbersTile({ className }: { className?: string }) {
  const [last, setLast] = useState(41);
  const number = (n: number) => `EX/26-27/${String(n).padStart(3, "0")}`;
  return (
    <Tile title="Numbers that carry on" line="The next number is ready when you open a new bill. A repeat is refused." className={`card ${className}`}>
      <ol className="num grid gap-2" aria-live="polite">
        {[last - 1, last].map((n) => <li key={n} className="flex items-center justify-between rounded-leaf border border-rule px-4 pb-2 pt-2.5 text-muted">{number(n)}<Icon name="check" className="size-5 text-success" /></li>)}
        <li key={last + 1} className="arrive flex items-center justify-between rounded-leaf border-[1.5px] border-ink bg-canary px-4 pb-2 pt-2.5 font-semibold text-ink">{number(last + 1)}<span className="text-sm">Next</span></li>
      </ol>
      <button type="button" className="btn btn-quiet btn-sm mt-4" onClick={() => setLast(last + 1)}>Make another bill</button>
    </Tile>
  );
}

const COPIES = [["Original", "for the recipient", "bg-sheet"], ["Duplicate", "for the transporter", "bg-pink"], ["Triplicate", "for you", "bg-canary"]] as const;
/** Point at the pile, or tab to it, and the three copies come apart. */
export const CopiesTile = ({ className }: { className?: string }) => (
  <Tile title="Three copies for goods" line="GST asks for three copies when goods move. Choose three and each one comes marked." className={`group bg-canary-pale ${className}`}>
    <ul className="grid gap-4 sm:grid-cols-3 sm:gap-0">
      {COPIES.map(([name, who, tone], i) => (
        <li key={name} style={{ zIndex: 3 - i }} className={`relative rounded-leaf border-[1.5px] border-ink p-4 pb-5 sm:even:text-right sm:last:text-right transition-transform duration-500 ease-out sm:min-h-44 ${tone} ${["sm:rotate-[-2deg] group-hover:rotate-0", "sm:-translate-x-[22%] sm:translate-y-2 sm:rotate-2 group-hover:translate-x-2 group-hover:translate-y-0 group-hover:rotate-0", "sm:-translate-x-[42%] sm:translate-y-4 sm:rotate-5 group-hover:translate-x-4 group-hover:translate-y-0 group-hover:rotate-0"][i]}`}>
          <span className="block font-bold text-ink">{name}</span><span className="block text-sm text-ink">{who}</span>
          <span aria-hidden="true" className="mt-5 grid gap-2 max-sm:hidden"><span className="h-px bg-ink/40" /><span className="h-px bg-ink/40" /><span className="h-px w-2/3 bg-ink/40" /></span>
        </li>
      ))}
    </ul>
  </Tile>
);

export function InclusiveTile({ className }: { className?: string }) {
  const [mode, setMode] = useState<"with" | "without">("with");
  const { totals } = calculateGst({
    taxMode: "GST", supplyType: "INTRA", pricesIncludeTax: mode === "with", roundOff: false,
    lines: [{ quantity: "1", unitPrice: "1180", discountType: "PERCENT", discountValue: "0", gstRate: "18", treatment: "TAXABLE" }],
  });
  const tax = Number((totals.tax * 1000n) / totals.grandTotal) / 10;
  return (
    <Tile title="Prices with GST inside, or on top" line="Quote the way your customer expects. The taxable value is worked out either way." className={`bg-pink-pale ${className}`}>
      <Segmented hideLegend legend="A price of ₹1,180" name="inclusive" value={mode} onChange={setMode} options={[{ value: "with", label: "₹1,180 with GST" }, { value: "without", label: "₹1,180 plus GST" }]} />
      <div aria-live="polite" className="num mt-5">
        <div aria-hidden="true" className="flex h-12 gap-0.5 overflow-hidden rounded-leaf"><span className="bg-ink" style={{ width: `${100 - tax}%` }} /><span className="flex-1 bg-rose" /></div>
        <dl className="mt-4 grid grid-cols-[1fr_auto] gap-y-1.5">
          <dt className="flex items-center gap-2"><span aria-hidden="true" className="size-2.5 rounded-[3px] bg-ink" />Taxable value</dt><dd className="text-right font-semibold text-ink">{formatINR(totals.taxable)}</dd>
          <dt className="flex items-center gap-2"><span aria-hidden="true" className="size-2.5 rounded-[3px] bg-rose" />GST at 18%</dt><dd className="text-right font-semibold text-ink">{formatINR(totals.tax)}</dd>
          <dt className="font-bold text-ink">Customer pays</dt><dd className="text-right font-bold text-ink">{formatINR(totals.grandTotal)}</dd>
        </dl>
      </div>
    </Tile>
  );
}

export const DetailsTile = ({ seller, className }: { seller: DocumentView["seller"]; className?: string }) => (
  <Tile title="Your details, saved once" line="Name, GSTIN, bank account and signature go on every bill after that." className={`card ${className}`}>
    <div className="rounded-leaf border border-rule p-5 text-sm">
      <p className="text-lead font-bold text-ink">{seller.name}</p>
      {seller.lines.map((text) => <p key={text}>{text}</p>)}
      <p className="mt-4 flex items-center gap-2 border-t border-rule pt-4 font-semibold text-success"><Icon name="check" className="size-5" /> On every new invoice</p>
    </div>
  </Tile>
);
