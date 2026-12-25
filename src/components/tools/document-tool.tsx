"use client";

import { useMemo, useState } from "react";
import { DocumentForm } from "@/components/invoice/document-form";
import { DocumentSheet } from "@/components/invoice/document-sheet";
import { EditorShell, useUnsavedWarning } from "@/components/invoice/editor-shell";
import { Button } from "@/components/ui/button";
import { Chips, TextField } from "@/components/ui/field";
import { Icon } from "@/components/ui/icons";
import { useDraft } from "@/hooks/use-draft";
import { useHydrated } from "@/hooks/use-hydrated";
import { addDays, formatIsoDate, isIsoDate, todayInIndia } from "@/lib/dates";
import { openInEditor } from "@/lib/draft";
import { divRound, formatINR } from "@/lib/money";
import { blankInvoice } from "@/modules/documents/blank";
import { previewDocument } from "@/modules/documents/preview";
import { CHALLAN_REASONS, type LineDocument } from "@/modules/documents/schema";
import { OTHER_COUNTRY, stateName } from "@/modules/gst/states";
import { Desk, schemaFor, ToolBar, useToolPdf } from "./document-kit";

type ToolKind = "QUOTATION" | "PROFORMA" | "CHALLAN";

const PREFIX = { QUOTATION: "QT-", PROFORMA: "PI-", CHALLAN: "DC-" } as const;
const SCHEMAS = { QUOTATION: schemaFor("QUOTATION"), PROFORMA: schemaFor("PROFORMA"), CHALLAN: schemaFor("CHALLAN") };

const VALIDITY = ["7", "15", "30"].map((value) => ({ value, label: `${value} days` }));
const ADVANCES = [
  { value: "Full payment before supply", label: "Full payment" },
  { value: "50% advance with the order, balance before dispatch", label: "50% advance" },
  { value: "30% advance with the order, balance in 15 days", label: "30% advance" },
];
const FULL_PAYMENT = ADVANCES[0]!.value;
/** The share asked for now, read back from the terms so the slider follows a typed change. */
const advanceShare = (terms: string) => (terms === FULL_PAYMENT ? 100 : Number(/^(\d{1,2})% advance/.exec(terms)?.[1] ?? 0));

/** A proforma asks for money, so it shows how much goes out now and how much waits. */
function Advance({ total, terms, onChange }: { total: bigint; terms: string; onChange: (terms: string) => void }) {
  const share = advanceShare(terms);
  const now = divRound(total * BigInt(share), 100n);
  const part = (label: string, value: bigint, tone: string) => <div><dt className="flex items-center gap-2 text-sm"><span aria-hidden="true" className={`size-2.5 rounded-[3px] ${tone}`} />{label}</dt><dd className="num mt-0.5 text-lead font-bold text-ink">{formatINR(value)}</dd></div>;
  return (
    <div className="rounded-leaf bg-pink-pale p-4 sm:p-5">
      <Chips legend="Ask the buyer for" name="advance" value={terms} options={ADVANCES} onChange={onChange} hint="Goes into the payment terms, where you can reword it." />
      <label className="mt-4 block text-sm font-semibold text-ink">Advance: {share || "not set"}{share > 0 && "%"}
        <input type="range" min={10} max={100} step={5} value={share || 10} onChange={(e) => onChange(e.target.value === "100" ? FULL_PAYMENT : `${e.target.value}% advance with the order, balance before dispatch`)} className="slider" />
      </label>
      <dl className="mt-1 grid grid-cols-2 gap-4" aria-live="polite">{part("To pay now", now, "bg-ink")}{part("Later", total - now, "bg-pink")}</dl>
    </div>
  );
}

/** Loads above this usually need an e-way bill. In paise. */
const EWAY_LIMIT = 50_000_00n;

function startingDraft(kind: ToolKind, today: string): LineDocument {
  const { dueDate: _due, status: _status, templateKey: _template, ...base } = blankInvoice({ business: null, number: `${PREFIX[kind]}0001`, today });
  // Job work, approval and the other reasons are not a sale, so no tax is due until someone says so.
  if (kind === "CHALLAN") return { ...base, taxMode: "NONE", reason: CHALLAN_REASONS[0], transporter: "", vehicleNumber: "", ewayBill: "" };
  return { ...base, validUntil: today ? addDays(today, 15) : "" };
}

/** Where the goods leave from and where they arrive, above the page that travels with them. */
function Route({ draft }: { draft: LineDocument }) {
  const place = (code: string) => (code === OTHER_COUNTRY ? "Outside India" : stateName(code));
  const from = place(draft.seller.stateCode);
  const to = place(draft.placeOfSupply);
  const stop = (label: string, name: string, state: string) => (
    <div className="min-w-0 flex-1"><p className="text-sm text-ink">{label}</p><p className="truncate font-bold text-ink">{name}</p><p className="truncate text-sm text-ink">{state || "State not chosen"}</p></div>
  );
  return (
    <div className="rounded-leaf border-[1.5px] border-ink bg-canary p-4">
      <div className="flex items-center gap-4">
        {stop("From", draft.seller.name || "Your business", from)}
        <span aria-hidden="true" className="flex flex-1 items-center gap-2 text-ink"><span className="flex-1 border-t-2 border-dashed border-ink" /><Icon name="truck" className="size-8" /><span className={`flex-1 border-t-2 border-ink ${from && to ? "" : "border-dashed"}`} /></span>
        {stop("To", draft.customer.name || "Consignee", to)}
      </div>
      <p className="mt-3 border-t border-ink pt-2.5 text-sm text-ink">{from && to ? (from === to ? "Moves within one state." : "Crosses a state border.") : "Pick both states to see the route."} The PDF has three marked copies: consignee, transporter and you.</p>
    </div>
  );
}

function Editor({ kind, today }: { kind: ToolKind; today: string }) {
  const [initial] = useState(() => startingDraft(kind, today));
  const form = useDraft<LineDocument>(initial, SCHEMAS[kind]);
  const { draft, errors, patch } = form;
  const pdf = useToolPdf(kind, form);
  const { view, result } = useMemo(() => previewDocument(kind, draft), [kind, draft]);
  useUnsavedWarning(draft !== initial && !pdf.busy);
  const total = result.totals.grandTotal;

  function makeInvoice() {
    if (!pdf.complete("turn it into an invoice")) return;
    const { seller, customer, payment, items, placeOfSupply, taxMode, pricesIncludeTax, roundOff, paymentTerms, notes, signatoryName } = draft;
    openInEditor({ seller, customer, payment, items, placeOfSupply, taxMode, pricesIncludeTax, roundOff, paymentTerms, notes, signatoryName });
  }

  const dated = isIsoDate(draft.issueDate);
  const extra = kind === "CHALLAN" ? (
    <>
      <div className="sm:col-span-2"><Chips legend="Reason for moving the goods" name="challan-reason" value={draft.reason ?? ""} options={CHALLAN_REASONS.map((reason) => ({ value: reason, label: reason }))} onChange={(reason) => patch({ reason })} /></div>
      <TextField label="Transporter" value={draft.transporter} maxLength={120} error={errors.transporter} onChange={(e) => patch({ transporter: e.target.value })} />
      <TextField label="Vehicle number" value={draft.vehicleNumber} maxLength={15} placeholder="MH 12 AB 1234" error={errors.vehicleNumber} onChange={(e) => patch({ vehicleNumber: e.target.value.toUpperCase() })} />
      <TextField label="E-way bill number" className="sm:col-span-2" value={draft.ewayBill} inputMode="numeric" maxLength={12} error={errors.ewayBill} onChange={(e) => patch({ ewayBill: e.target.value })}
        hint={total > EWAY_LIMIT && !draft.ewayBill ? `These goods are worth ${formatINR(total)}. Above ${formatINR(EWAY_LIMIT, { trimPaise: true })} you usually need an e-way bill, made on the government portal.` : "If you have made one on the government portal."} />
    </>
  ) : (
    <>
      {kind === "PROFORMA" && <div className="sm:col-span-2"><Advance total={total} terms={draft.paymentTerms} onChange={(paymentTerms) => patch({ paymentTerms })} /></div>}
      <TextField label="Valid until" type="date" value={draft.validUntil} min={draft.issueDate} error={errors.validUntil} onChange={(e) => patch({ validUntil: e.target.value })} />
      <Chips legend="Price holds for" name="validity" value={(dated && VALIDITY.find(({ value }) => addDays(draft.issueDate, Number(value)) === draft.validUntil)?.value) || ""} options={VALIDITY} onChange={(days) => dated && patch({ validUntil: addDays(draft.issueDate, Number(days)) })} />
    </>
  );

  const convert = (
    <div className={`flex flex-wrap items-center gap-x-5 gap-y-3 rounded-leaf border-[1.5px] border-ink p-4 ${kind === "QUOTATION" ? "bg-canary" : "bg-pink"}`}>
      <div className="min-w-52 flex-1">
        <p className="font-bold text-ink">{kind === "QUOTATION" ? "Customer said yes?" : "Ready to supply?"}</p>
        <p className="text-sm text-ink">{kind === "QUOTATION" && draft.validUntil && isIsoDate(draft.validUntil) ? `This price holds until ${formatIsoDate(draft.validUntil)}. ` : ""}Everything you typed moves to the invoice.</p>
      </div>
      <Button variant="quiet" className="border-ink! bg-sheet!" onClick={makeInvoice}><Icon name="swap" /> Turn into an invoice</Button>
    </div>
  );

  return (
    <EditorShell
      form={
        <DocumentForm kind={kind} draft={draft} errors={errors} view={view} result={result} sellerOpen onChange={patch} extra={extra}>
          {kind !== "CHALLAN" && <div className="lg:hidden">{convert}</div>}
        </DocumentForm>
      }
      preview={<Desk top={kind === "CHALLAN" ? <Route draft={draft} /> : convert}><DocumentSheet view={view} watermark /></Desk>}
      actions={<ToolBar label={kind === "CHALLAN" ? "Goods worth" : "Grand total"} total={view.grandTotal.value} unfinished={form.unfinished} pdf={pdf} />}
    />
  );
}

/** Remounts once in the browser, so a page built last week still starts with today's date. */
export function DocumentTool({ kind }: { kind: ToolKind }) {
  const hydrated = useHydrated();
  return <Editor key={String(hydrated)} kind={kind} today={hydrated ? todayInIndia() : ""} />;
}
