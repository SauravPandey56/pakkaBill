"use client";

import { Fragment, useState, type ReactNode } from "react";
import { CheckboxField, SelectField, TextAreaField, TextField } from "@/components/ui/field";
import { BLANK_ITEM } from "@/modules/documents/blank";
import type { CustomerInput, ItemInput, LineDocument, LineDocumentKind } from "@/modules/documents/schema";
import type { DocumentView } from "@/modules/documents/view";
import type { GstResult } from "@/modules/gst/engine";
import { isValidGstin } from "@/modules/gst/gstin";
import { OTHER_COUNTRY } from "@/modules/gst/states";
import { BillTotals, CustomerFields, Fold, hasPaymentError, hasSellerError, ItemRows, PaymentFields, Section, SellerFields, stateOptions, type Errors } from "./editor-parts";

const NAMES = { INVOICE: "Invoice", QUOTATION: "Quotation", PROFORMA: "Proforma invoice", CHALLAN: "Challan" } as const;

type Part = "document" | "seller" | "customer" | "items" | "payment" | "terms";
/** Each document starts from the question it answers. */
const ORDER: Record<LineDocumentKind, Part[]> = {
  INVOICE: ["document", "seller", "customer", "items", "payment", "terms"],
  // What the job costs, then who asked.
  QUOTATION: ["items", "customer", "seller", "document", "payment", "terms"],
  // Who is buying, the full cost, then how much to send now and where.
  PROFORMA: ["customer", "items", "document", "payment", "seller", "terms"],
  // Why the goods are moving and on what, then what they are, from where and to where.
  CHALLAN: ["document", "items", "seller", "customer", "terms"],
};
const TITLES: Record<LineDocumentKind, Partial<Record<Part, string>>> = {
  INVOICE: {}, QUOTATION: { items: "What you are quoting for" }, PROFORMA: { customer: "Buyer", document: "What to pay now" }, CHALLAN: { items: "Goods", seller: "From", customer: "Deliver to", document: "Why the goods are moving" },
};

interface Props {
  kind: LineDocumentKind;
  draft: LineDocument;
  errors: Errors;
  view: DocumentView;
  result: GstResult;
  past?: CustomerInput[];
  /** Fields that belong to one kind of document, shown beside the number and date. */
  extra: ReactNode;
  numberHint?: string;
  sellerOpen: boolean;
  onChange: (patch: Partial<LineDocument>) => void;
  children?: ReactNode;
}

/** The fields shared by invoices, quotations, proforma invoices and challans. */
export function DocumentForm({ kind, draft, errors, view, result, past = [], extra, numberHint, sellerOpen, onChange, children }: Props) {
  const [keys, setKeys] = useState(() => draft.items.map((_, i) => i));
  const [nextKey, setNextKey] = useState(draft.items.length);
  const [firstAdded] = useState(draft.items.length);
  const { seller, customer, payment, items } = draft;
  const gst = draft.taxMode === "GST";

  /** A registered customer's GSTIN starts with their state, the usual place of supply. */
  const customerChange = (patch: Partial<CustomerInput>) => onChange({
    customer: { ...customer, ...patch },
    ...(patch.gstin && isValidGstin(patch.gstin) && { placeOfSupply: patch.gstin.slice(0, 2) }),
  });

  const insert = (index: number, item: ItemInput) => {
    onChange({ items: items.toSpliced(index, 0, item) });
    setKeys(keys.toSpliced(index, 0, nextKey));
    setNextKey(nextKey + 1);
  };
  // These two open with their own question. The number and date are already filled in.
  const extraFirst = kind === "PROFORMA" || kind === "CHALLAN";
  const title = (part: Part, usual: string) => TITLES[kind][part] ?? usual;

  const parts: Record<Part, ReactNode> = {
    document: (
      <Section title={title("document", NAMES[kind])}>
        <div className="grid gap-4 sm:grid-cols-2">
          {extraFirst && extra}
          <TextField label={`${NAMES[kind]} number`} value={draft.number} maxLength={16} spellCheck={false} error={errors.number} hint={numberHint} onChange={(e) => onChange({ number: e.target.value })} />
          <TextField label="Date" type="date" value={draft.issueDate} error={errors.issueDate} onChange={(e) => onChange({ issueDate: e.target.value })} />
          {!extraFirst && extra}
        </div>
      </Section>
    ),
    seller: (
      <Fold title={title("seller", "Your business")} summary={[seller.name, seller.gstin].filter(Boolean).join(", ") || "Not filled in"} startOpen={sellerOpen} hasError={hasSellerError(errors)}>
        <SellerFields value={seller} errors={errors} onChange={(patch) => onChange({ seller: { ...seller, ...patch } })} />
      </Fold>
    ),
    customer: (
      <Section title={title("customer", "Customer")}>
        <CustomerFields value={customer} errors={errors} past={past} onChange={customerChange} onPick={customerChange} />
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <SelectField label="Place of supply" value={draft.placeOfSupply} error={errors.placeOfSupply} hint="Usually where the goods or service reach the customer." onChange={(e) => onChange({ placeOfSupply: e.target.value })}>
            {!draft.placeOfSupply && <option value="">Choose a state</option>}{stateOptions}<option value={OTHER_COUNTRY}>Outside India</option>
          </SelectField>
        </div>
      </Section>
    ),
    items: (
      <Section title={title("items", "Items")}>
        <div className="mb-5 grid gap-3 sm:grid-cols-2">
          <CheckboxField label="Charge GST" hint={gst ? "Needs your GSTIN" : kind === "CHALLAN" ? "Turn on only if this movement is itself a supply" : "Turn on if you are registered"} checked={gst} onChange={(e) => onChange({ taxMode: e.target.checked ? "GST" : "NONE" })} />
          {gst && <CheckboxField label="Prices already include GST" checked={draft.pricesIncludeTax} onChange={(e) => onChange({ pricesIncludeTax: e.target.checked })} />}
          <CheckboxField label="Round to the nearest rupee" checked={draft.roundOff} onChange={(e) => onChange({ roundOff: e.target.checked })} />
        </div>
        <ItemRows items={items} keys={keys} added={firstAdded} errors={errors} lines={result.lines} gst={gst}
          onChange={(index, patch) => onChange({ items: items.map((item, i) => (i === index ? { ...item, ...patch } : item)) })}
          onAdd={() => insert(items.length, { ...BLANK_ITEM, gstRate: items.at(-1)?.gstRate || BLANK_ITEM.gstRate })}
          onCopy={(index) => insert(index + 1, items[index]!)}
          onRemove={(index) => { onChange({ items: items.filter((_, i) => i !== index) }); setKeys(keys.filter((_, i) => i !== index)); }} />
        <BillTotals view={view} totals={result.totals} from={seller.stateCode} to={draft.placeOfSupply} />
      </Section>
    ),
    payment: (
      <Fold title="Payment details" summary={payment.upiId || payment.bankName || "Not filled in"} startOpen={kind === "PROFORMA"} hasError={hasPaymentError(errors)}>
        <PaymentFields value={payment} errors={errors} onChange={(patch) => onChange({ payment: { ...payment, ...patch } })} />
      </Fold>
    ),
    terms: (
      <Section title="Terms and signature">
        <div className="grid gap-4">
          {kind !== "CHALLAN" && <TextField label="Payment terms" value={draft.paymentTerms} maxLength={300} placeholder="Due in 15 days" error={errors.paymentTerms} onChange={(e) => onChange({ paymentTerms: e.target.value })} />}
          <TextAreaField label="Notes" value={draft.notes} maxLength={1000} error={errors.notes} onChange={(e) => onChange({ notes: e.target.value })} />
          <TextField label="Signatory name" value={draft.signatoryName} maxLength={80} error={errors.signatoryName} onChange={(e) => onChange({ signatoryName: e.target.value })} />
        </div>
      </Section>
    ),
  };

  return (
    <div className="grid gap-4 sm:gap-5">
      {ORDER[kind].map((part) => <Fragment key={part}>{parts[part]}</Fragment>)}
      {children}
    </div>
  );
}
