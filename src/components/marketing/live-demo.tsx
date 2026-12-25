"use client";

import { AnimatePresence, LazyMotion, MotionConfig, domAnimation, m } from "framer-motion";
import { useState } from "react";
import { DocumentSheet } from "@/components/invoice/document-sheet";
import { Button } from "@/components/ui/button";
import { NumberField, Segmented, SelectField, TextField } from "@/components/ui/field";
import { Icon } from "@/components/ui/icons";
import { openInEditor } from "@/lib/draft";
import { previewDocument } from "@/modules/documents/preview";
import { SAMPLE_INVOICE } from "@/modules/documents/sample";
import { PREMIUM_TEMPLATE_KEYS } from "@/modules/documents/templates";
import { GST_STATES } from "@/modules/gst/states";

const TEMPLATES = [
  { value: "classic", label: "Classic" }, { value: "compact", label: "Compact" }, { value: "letterhead", label: "Letterhead" }, { value: "band", label: "Band" }, { value: "ledger", label: "Ledger" },
] as const;
type TemplateKey = (typeof TEMPLATES)[number]["value"];
type Row = { id: number; name: string; quantity: string; unitPrice: string };

const START: Row[] = SAMPLE_INVOICE.items.map((item, id) => ({ id, name: item.name, quantity: item.quantity, unitPrice: item.unitPrice }));

/** The real calculator and the real template, on a cut-down form. */
export function LiveDemo() {
  const [customer, setCustomer] = useState(SAMPLE_INVOICE.customer.name);
  const [place, setPlace] = useState(SAMPLE_INVOICE.placeOfSupply);
  const [rows, setRows] = useState(START);
  const [nextId, setNextId] = useState(START.length);
  const [template, setTemplate] = useState<TemplateKey>("classic");

  const items = rows.map((row, i) => ({ ...(SAMPLE_INVOICE.items[i] ?? { ...SAMPLE_INVOICE.items[0]!, hsnSac: "", description: "" }), name: row.name, quantity: row.quantity, unitPrice: row.unitPrice }));
  const premium = PREMIUM_TEMPLATE_KEYS.includes(template);
  const { view } = previewDocument("INVOICE", { ...SAMPLE_INVOICE, customer: { ...SAMPLE_INVOICE.customer, name: customer }, placeOfSupply: place, items });
  const change = (id: number, patch: Partial<Row>) => setRows(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));

  const keepGoing = () => openInEditor({ customer: { name: customer, address: "", gstin: "", email: "", phone: "" }, placeOfSupply: place, items });

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user" transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}>
        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:gap-12">
          <form className="card grid gap-5 p-5 sm:p-7" onSubmit={(event) => { event.preventDefault(); keepGoing(); }}>
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField label="Customer" value={customer} maxLength={60} onChange={(event) => setCustomer(event.target.value)} />
              <SelectField label="Their state" value={place} onChange={(event) => setPlace(event.target.value)}>
                {GST_STATES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
              </SelectField>
            </div>
            <div>
              <p aria-hidden="true" className="mb-1 text-sm font-semibold text-ink sm:hidden">Item, quantity and price</p>
              <div aria-hidden="true" className="mb-1 grid grid-cols-[minmax(0,1fr)_4rem_6rem_2.75rem] gap-2 text-sm font-semibold text-ink max-sm:hidden"><span>Item</span><span>Qty</span><span>Price</span></div>
              <AnimatePresence initial={false}>
                {rows.map((row, i) => (
                  <m.div key={row.id} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -16 }} className="mb-2 grid grid-cols-[5rem_minmax(0,1fr)_2.75rem] gap-2 max-sm:mb-4 sm:grid-cols-[minmax(0,1fr)_4rem_6rem_2.75rem]">
                    <TextField bare className="max-sm:col-span-3" label={`Item ${i + 1} name`} value={row.name} maxLength={80} onChange={(event) => change(row.id, { name: event.target.value })} />
                    <NumberField bare label={`Item ${i + 1} quantity`} value={row.quantity} maxLength={7} onChange={(event) => change(row.id, { quantity: event.target.value })} />
                    <NumberField bare label={`Item ${i + 1} price`} value={row.unitPrice} maxLength={10} onChange={(event) => change(row.id, { unitPrice: event.target.value })} />
                    <button type="button" disabled={rows.length === 1} onClick={() => setRows(rows.filter((other) => other.id !== row.id))} aria-label={`Remove item ${i + 1}`} className="btn btn-plain px-0"><Icon name="trash" /></button>
                  </m.div>
                ))}
              </AnimatePresence>
              <Button variant="quiet" size="sm" disabled={rows.length >= 4} onClick={() => { setRows([...rows, { id: nextId, name: "Another item", quantity: "1", unitPrice: "500" }]); setNextId(nextId + 1); }}><Icon name="plus" /> Add item</Button>
            </div>
            <Segmented legend="Template" name="demo-template" value={template} options={TEMPLATES} onChange={setTemplate} />
            <div className="flex flex-wrap items-center gap-4">
              <Button type="submit" size="lg">Continue with this bill</Button>
              <p className="text-sm text-muted">{premium ? "A Premium template, with no watermark." : "A Free template. The PDF has a watermark."}</p>
            </div>
          </form>
          <m.div key={template} initial={{ opacity: 0.4, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.42 }} className="mx-auto w-full max-w-[34rem]">
            <DocumentSheet view={view} templateKey={template} watermark={!premium} brandColor={template === "band" ? "#a92f52" : undefined} />
          </m.div>
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}
