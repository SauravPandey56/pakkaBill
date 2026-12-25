"use client";

import { useId, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { NumberField, SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { Icon } from "@/components/ui/icons";
import { formatINR } from "@/lib/money";
import type { DocumentView } from "@/modules/documents/view";
import { MAX_ITEMS, type CustomerInput, type ItemInput, type PaymentInput, type SellerInput } from "@/modules/documents/schema";
import type { GstLineResult, GstTotals } from "@/modules/gst/engine";
import { GST_RATES } from "@/modules/gst/rates";
import { GST_STATES, OTHER_COUNTRY, stateName } from "@/modules/gst/states";

export type Errors = Record<string, string>;
const errorsUnder = (errors: Errors, prefix: string) => Object.keys(errors).some((key) => key.startsWith(`${prefix}.`));

export const stateOptions = GST_STATES.map(([code, name]) => <option key={code} value={code}>{name} ({code})</option>);

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card p-4 sm:p-6">
      <h2 className="title mb-4">{title}</h2>
      {children}
    </section>
  );
}

/** A section that starts closed, for details that rarely change. Opens by itself when it holds an error. */
export function Fold({ title, summary, startOpen = false, hasError, children }: { title: string; summary: string; startOpen?: boolean; hasError: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <details open={open || hasError} onToggle={(event) => setOpen(event.currentTarget.open)} className="card group px-4 py-2 sm:px-6 sm:py-3">
      <summary className="flex min-h-12 list-none items-center justify-between gap-4 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0"><span className="title block text-ink">{title}</span><span className="block truncate text-sm text-muted group-open:hidden">{summary}</span></span>
        <Icon name="chevron" className="size-5 text-ink transition-transform duration-200 group-open:rotate-180" />
      </summary>
      <div className="pb-2 pt-3">{children}</div>
    </details>
  );
}

export function SellerFields({ value, errors, onChange }: { value: SellerInput; errors: Errors; onChange: (patch: Partial<SellerInput>) => void }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField label="Business name" autoComplete="organization" value={value.name} maxLength={120} error={errors["seller.name"]} onChange={(e) => onChange({ name: e.target.value })} className="sm:col-span-2" />
      <TextAreaField label="Address" value={value.address} maxLength={400} rows={3} error={errors["seller.address"]} onChange={(e) => onChange({ address: e.target.value })} className="sm:col-span-2" />
      <TextField label="GSTIN" value={value.gstin} maxLength={15} autoCapitalize="characters" spellCheck={false} error={errors["seller.gstin"]}
        onChange={(e) => { const gstin = e.target.value.toUpperCase(); onChange({ gstin, ...(GST_STATES.some(([code]) => gstin.length === 15 && gstin.startsWith(code)) && { stateCode: gstin.slice(0, 2) }) }); }} />
      <SelectField label="State" value={value.stateCode} error={errors["seller.stateCode"]} onChange={(e) => onChange({ stateCode: e.target.value })}>{!value.stateCode && <option value="">Choose a state</option>}{stateOptions}</SelectField>
      <TextField label="Phone" type="tel" value={value.phone} error={errors["seller.phone"]} onChange={(e) => onChange({ phone: e.target.value })} />
      <TextField label="Email" type="email" value={value.email} error={errors["seller.email"]} onChange={(e) => onChange({ email: e.target.value })} />
    </div>
  );
}

export function CustomerFields({ value, errors, past, onChange, onPick }: { value: CustomerInput; errors: Errors; past: CustomerInput[]; onChange: (patch: Partial<CustomerInput>) => void; onPick?: (customer: CustomerInput) => void }) {
  const listId = useId();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {past.length > 0 && (
        <div role="group" aria-label="Recent customers" className="flex flex-wrap gap-2 sm:col-span-2">
          {past.slice(0, 4).map((customer) => <button key={customer.name} type="button" aria-pressed={customer.name === value.name} onClick={() => onPick?.(customer)} className="chip aria-pressed:border-ink aria-pressed:bg-canary"><span className="max-w-56 truncate">{customer.name}</span></button>)}
        </div>
      )}
      <div className="sm:col-span-2">
        <TextField label="Customer name" value={value.name} maxLength={120} list={past.length ? listId : undefined} autoComplete="off" error={errors["customer.name"]}
          hint={past.length ? "Pick a past customer, or type a new name." : undefined}
          onChange={(e) => {
            const known = past.find((customer) => customer.name === e.target.value);
            if (known) onPick?.(known); else onChange({ name: e.target.value });
          }} />
        <datalist id={listId}>{past.map((customer) => <option key={customer.name} value={customer.name} />)}</datalist>
      </div>
      <TextAreaField label="Address" value={value.address} maxLength={400} rows={3} error={errors["customer.address"]} onChange={(e) => onChange({ address: e.target.value })} className="sm:col-span-2" />
      <TextField label="GSTIN (if registered)" value={value.gstin} maxLength={15} autoCapitalize="characters" spellCheck={false} error={errors["customer.gstin"]} onChange={(e) => onChange({ gstin: e.target.value.toUpperCase() })} />
      <TextField label="Phone" type="tel" value={value.phone} error={errors["customer.phone"]} onChange={(e) => onChange({ phone: e.target.value })} />
      <TextField label="Email" type="email" value={value.email} error={errors["customer.email"]} onChange={(e) => onChange({ email: e.target.value })} className="sm:col-span-2" />
    </div>
  );
}


const TREATMENTS = [["ZERO_RATED", "Zero-rated (export or SEZ)"], ["NIL_RATED", "Nil-rated"], ["EXEMPT", "Exempt"]] as const;
const isListedRate = (rate: string) => GST_RATES.some((option) => option.value === rate);

/** The rate and the kind of supply are one question to the person filling this in. */
function RateField({ item, error, onChange }: { item: ItemInput; error?: string; onChange: (patch: Partial<ItemInput>) => void }) {
  const [custom, setCustom] = useState(!isListedRate(item.gstRate));
  const typing = item.treatment === "TAXABLE" && custom;
  return (
    <>
      <SelectField label="GST" value={item.treatment !== "TAXABLE" ? item.treatment : custom ? "CUSTOM" : item.gstRate} error={typing ? undefined : error}
        onChange={(e) => {
          const choice = e.target.value;
          const treatment = TREATMENTS.find(([key]) => key === choice)?.[0];
          setCustom(choice === "CUSTOM");
          if (treatment) onChange({ treatment, gstRate: "0" });
          else onChange({ treatment: "TAXABLE", gstRate: choice === "CUSTOM" ? "" : choice });
        }}>
        {GST_RATES.map((rate) => <option key={rate.value} value={rate.value}>{rate.label}</option>)}
        <option value="CUSTOM">Another rate</option>
        {TREATMENTS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </SelectField>
      {typing && <NumberField label="Rate %" value={item.gstRate} maxLength={6} error={error} onChange={(e) => onChange({ gstRate: e.target.value })} />}
    </>
  );
}

/** What most lines leave empty. Opens by itself once it holds something. */
function ItemExtras({ item, errors, onChange }: { item: ItemInput; errors: { description?: string; discount?: string }; onChange: (patch: Partial<ItemInput>) => void }) {
  const [open, setOpen] = useState(Boolean(item.description) || !["", "0"].includes(item.discountValue));
  return (
    <details open={open || Boolean(errors.description ?? errors.discount)} onToggle={(event) => setOpen(event.currentTarget.open)} className="group/more col-span-6 sm:col-span-12">
      <summary className="inline-flex min-h-9 list-none items-center gap-1.5 text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden"><Icon name="chevron" className="size-4 -rotate-90 transition-transform duration-200 group-open/more:rotate-0" />Description and discount</summary>
      <div className="mt-2 grid gap-3 sm:grid-cols-[minmax(0,1fr)_13rem]">
        <TextField label="Description" value={item.description} maxLength={500} error={errors.description} onChange={(e) => onChange({ description: e.target.value })} />
        <div className="grid grid-cols-[minmax(0,1fr)_5rem] items-start gap-2">
          <NumberField label="Discount" value={item.discountValue} maxLength={13} error={errors.discount} onChange={(e) => onChange({ discountValue: e.target.value })} onBlur={() => { if (item.discountValue.trim() === "") onChange({ discountValue: "0" }); }} />
          <SelectField label="In" value={item.discountType} onChange={(e) => onChange({ discountType: e.target.value as ItemInput["discountType"] })}><option value="PERCENT">%</option><option value="AMOUNT">₹</option></SelectField>
        </div>
      </div>
    </details>
  );
}

export function ItemRows({ items, keys, added, errors, lines, gst, onChange, onAdd, onCopy, onRemove }: {
  items: ItemInput[]; keys: number[]; errors: Errors; lines: GstLineResult[]; gst: boolean;
  /** Keys from this one up were added by hand, so the cursor goes straight into them. */
  added: number;
  onChange: (index: number, patch: Partial<ItemInput>) => void; onAdd: () => void; onCopy: (index: number) => void; onRemove: (index: number) => void;
}) {
  const full = items.length >= MAX_ITEMS;
  return (
    <div>
      {errors.items && <p className="mb-3 text-sm font-semibold text-error">{errors.items}</p>}
      <ol>
        {items.map((item, i) => {
          const at = (field: keyof ItemInput) => errors[`items.${i}.${field}`];
          const set = (patch: Partial<ItemInput>) => onChange(i, patch);
          return (
            <li key={keys[i]} className="border-t border-rule py-5 first:border-t-0 first:pt-0">
              <fieldset>
                <legend className="sr-only">Item {i + 1}</legend>
                <div className="grid grid-cols-6 gap-3 sm:grid-cols-12">
                  <TextField label={`Item ${i + 1}`} value={item.name} maxLength={160} autoFocus={keys[i]! >= added} error={at("name")} onChange={(e) => set({ name: e.target.value })} className="col-span-6 sm:col-span-9" />
                  <TextField label="HSN/SAC" value={item.hsnSac} inputMode="numeric" maxLength={8} error={at("hsnSac")} onChange={(e) => set({ hsnSac: e.target.value })} className="col-span-3" />
                  <NumberField label="Quantity" value={item.quantity} maxLength={11} error={at("quantity")} onChange={(e) => set({ quantity: e.target.value })} className="col-span-3" />
                  <TextField label="Unit" value={item.unit} placeholder="pcs" maxLength={12} error={at("unit")} onChange={(e) => set({ unit: e.target.value })} className="col-span-3 sm:col-span-2" />
                  <NumberField label="Price (₹)" value={item.unitPrice} maxLength={13} error={at("unitPrice")} onChange={(e) => set({ unitPrice: e.target.value })} className={`col-span-3 ${gst ? "" : "max-sm:col-span-6"}`} />
                  {gst && <div className="col-span-6 grid auto-cols-fr grid-flow-col gap-2 sm:col-span-4"><RateField item={item} error={at("gstRate")} onChange={set} /></div>}
                  <ItemExtras item={item} errors={{ description: at("description"), discount: at("discountValue") }} onChange={set} />
                </div>
                <div className="mt-2 flex items-center gap-1">
                  <Button variant="plain" size="sm" className="-ml-2.5" disabled={full} onClick={() => onCopy(i)} aria-label={`Copy item ${i + 1}`}><Icon name="copy" /> Copy</Button>
                  <Button variant="plain" size="sm" disabled={items.length === 1} onClick={() => onRemove(i)} aria-label={`Remove item ${i + 1}`}><Icon name="trash" /> Remove</Button>
                  <p className="num ml-auto text-right leading-tight"><span className="sr-only">Item {i + 1} amount </span><span className="font-semibold text-ink">{formatINR(lines[i]?.total ?? 0n)}</span>{gst && (lines[i]?.tax ?? 0n) > 0n && <span className="block text-sm text-muted">with {formatINR(lines[i]!.tax)} GST</span>}</p>
                </div>
              </fieldset>
            </li>
          );
        })}
      </ol>
      <Button variant="quiet" className="mt-1" disabled={full} onClick={onAdd}><Icon name="plus" /> Add item</Button>
    </div>
  );
}

const placeName = (code: string) => (code === OTHER_COUNTRY ? "outside India" : stateName(code));

/** The sum under the items, and why this kind of GST applies. */
export function BillTotals({ view, totals, from, to }: { view: DocumentView; totals: GstTotals; from: string; to: string }) {
  const [seller, buyer] = [placeName(from), placeName(to)];
  const taxShare = totals.grandTotal > 0n ? Number((totals.tax * 1000n) / totals.grandTotal) / 10 : 0;
  return (
    <div className="mt-6 rounded-leaf bg-leaf p-4 sm:p-5">
      {view.showTax && <p className="mb-3 text-sm text-ink">{!seller || !buyer ? "Pick your state and the place of supply to see which GST applies." : from === to ? `Sold within ${seller}, so the tax is CGST and SGST in equal halves.` : `From ${seller} to ${buyer}, so the tax is IGST.`}</p>}
      {view.showTax && taxShare > 0 && <div aria-hidden="true" className="relative mb-3 h-3 overflow-hidden rounded-[4px] bg-ink"><span className="absolute inset-0 border-l-2 border-leaf bg-rose transition-transform duration-300" style={{ transform: `translateX(${100 - taxShare}%)` }} /></div>}
      <dl className="num grid grid-cols-[1fr_auto] gap-y-1.5 text-sm">
        {view.totals.map((row) => <div key={row.label} className="contents"><dt>{row.label}</dt><dd className="pl-6 text-right font-semibold text-ink">{row.value}</dd></div>)}
        <dt className="mt-1 border-t border-ink pt-2.5 text-base font-bold text-ink">{view.grandTotal.label}</dt><dd className="mt-1 border-t border-ink pl-6 pt-2.5 text-right text-base font-bold text-ink">{view.grandTotal.value}</dd>
      </dl>
    </div>
  );
}

export const hasSellerError = (errors: Errors) => errorsUnder(errors, "seller");
export const hasPaymentError = (errors: Errors) => errorsUnder(errors, "payment");

export function PaymentFields({ value, errors, onChange }: { value: PaymentInput; errors: Errors; onChange: (patch: Partial<PaymentInput>) => void }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField label="UPI ID" value={value.upiId} placeholder="name@bank" spellCheck={false} error={errors["payment.upiId"]} onChange={(e) => onChange({ upiId: e.target.value })} />
      <TextField label="Bank" value={value.bankName} maxLength={80} error={errors["payment.bankName"]} onChange={(e) => onChange({ bankName: e.target.value })} />
      <TextField label="Account name" value={value.accountName} maxLength={120} error={errors["payment.accountName"]} onChange={(e) => onChange({ accountName: e.target.value })} />
      <TextField label="Account number" value={value.accountNumber} inputMode="numeric" autoComplete="off" maxLength={18} error={errors["payment.accountNumber"]} onChange={(e) => onChange({ accountNumber: e.target.value })} />
      <TextField label="IFSC" value={value.ifsc} maxLength={11} spellCheck={false} error={errors["payment.ifsc"]} onChange={(e) => onChange({ ifsc: e.target.value.toUpperCase() })} />
    </div>
  );
}
