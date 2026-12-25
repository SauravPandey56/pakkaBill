"use client";

import { useMemo, useState } from "react";
import { ReceiptSheet } from "@/components/invoice/document-sheet";
import { CustomerFields, Section, SellerFields } from "@/components/invoice/editor-parts";
import { EditorShell, useUnsavedWarning } from "@/components/invoice/editor-shell";
import { Chips, MoneyField, TextAreaField, TextField } from "@/components/ui/field";
import { useDraft } from "@/hooks/use-draft";
import { useHydrated } from "@/hooks/use-hydrated";
import { isIsoDate, todayInIndia } from "@/lib/dates";
import { amountInWords, parseDecimal } from "@/lib/money";
import { PAYMENT_MODES, type ReceiptInput } from "@/modules/documents/schema";
import { buildReceiptView } from "@/modules/documents/view";
import { Desk, schemaFor, ToolBar, useToolPdf } from "./document-kit";

const SCHEMA = schemaFor("RECEIPT");
/** Cash above this has traditionally needed a revenue stamp. In paise. */
const STAMP_LIMIT = 5_000_00n;

const REFERENCE_HINTS: Record<ReceiptInput["mode"], string> = {
  UPI: "The UPI transaction number.", Cash: "A voucher number, if you use them.", "Bank transfer": "The UTR number from the bank.",
  Cheque: "The cheque number and bank.", Card: "The last 4 digits or the approval code. Never the full card number.", Other: "Anything that helps you match the payment later.",
};

const startingReceipt = (today: string): ReceiptInput => ({
  number: "RC-0001", issueDate: today, amount: "", mode: "UPI", reference: "", towards: "", notes: "", signatoryName: "",
  seller: { name: "", address: "", stateCode: "", gstin: "", email: "", phone: "" }, customer: { name: "", address: "", gstin: "", email: "", phone: "" },
});

function Editor({ today }: { today: string }) {
  const [initial] = useState(() => startingReceipt(today));
  const form = useDraft<ReceiptInput>(initial, SCHEMA);
  const { draft, errors, patch } = form;
  const pdf = useToolPdf("RECEIPT", form);
  useUnsavedWarning(draft !== initial && !pdf.busy);
  const paise = parseDecimal(draft.amount, 2) ?? 0n;
  const view = useMemo(() => buildReceiptView({
    ...draft, amount: parseDecimal(draft.amount, 2) === null ? "0" : draft.amount, issueDate: isIsoDate(draft.issueDate) ? draft.issueDate : "2026-01-01",
  }), [draft]);

  return (
    <EditorShell
      preview={<Desk><ReceiptSheet view={view} watermark /></Desk>}
      actions={<ToolBar label="Received" total={view.amount} unfinished={form.unfinished} pdf={pdf} />}
      form={
        <div className="grid gap-4 sm:gap-5">
          <div className="grid gap-5 rounded-leaf border-[1.5px] border-ink bg-canary p-4 sm:p-6">
            <MoneyField label="Amount received (₹)" value={draft.amount} maxLength={13} error={errors.amount} onChange={(e) => patch({ amount: e.target.value })} />
            <p className={`text-ink max-sm:min-h-[3em] ${paise ? "font-semibold" : ""}`} aria-live="polite">{paise ? amountInWords(paise) : "The amount in words is written for you."}</p>
          </div>
          <Section title="How it was paid">
            <div className="grid gap-5">
              <Chips legend="Paid by" name="payment-mode" value={draft.mode} options={PAYMENT_MODES.map((mode) => ({ value: mode, label: mode }))} onChange={(mode) => patch({ mode })}
                hint={draft.mode === "Cash" && paise > STAMP_LIMIT ? "Cash above ₹5,000 may need a one-rupee revenue stamp. Leave room for it by the signature." : undefined} />
              <TextField label="Received towards" value={draft.towards} maxLength={200} placeholder="Advance for order 118" error={errors.towards} onChange={(e) => patch({ towards: e.target.value })} />
              <TextField label="Reference" value={draft.reference} maxLength={60} hint={REFERENCE_HINTS[draft.mode]} error={errors.reference} onChange={(e) => patch({ reference: e.target.value })} />
              <div className="grid grid-cols-2 gap-4">
                <TextField label="Receipt number" value={draft.number} maxLength={16} spellCheck={false} error={errors.number} onChange={(e) => patch({ number: e.target.value })} />
                <TextField label="Date" type="date" value={draft.issueDate} error={errors.issueDate} onChange={(e) => patch({ issueDate: e.target.value })} />
              </div>
            </div>
          </Section>
          <Section title="Received from"><CustomerFields value={draft.customer} errors={errors} past={[]} onChange={(change) => patch({ customer: { ...draft.customer, ...change } })} /></Section>
          <Section title="Your business"><SellerFields value={draft.seller} errors={errors} onChange={(change) => patch({ seller: { ...draft.seller, ...change } })} /></Section>
          <Section title="Notes and signature">
            <div className="grid gap-4">
              <TextAreaField label="Notes" value={draft.notes} maxLength={1000} error={errors.notes} onChange={(e) => patch({ notes: e.target.value })} />
              <TextField label="Signatory name" value={draft.signatoryName} maxLength={80} error={errors.signatoryName} onChange={(e) => patch({ signatoryName: e.target.value })} />
            </div>
          </Section>
        </div>
      }
    />
  );
}

export function ReceiptTool() {
  const hydrated = useHydrated();
  return <Editor key={String(hydrated)} today={hydrated ? todayInIndia() : ""} />;
}
