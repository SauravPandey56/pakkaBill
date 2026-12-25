"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useRef, useState } from "react";
import { UpgradeLink } from "@/components/marketing/tracked";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-dialog";
import { PageHead } from "@/components/ui/card";
import { Notice } from "@/components/ui/feedback";
import { SelectField, TextField } from "@/components/ui/field";
import { Icon } from "@/components/ui/icons";
import { useDraft } from "@/hooks/use-draft";
import { useHydrated } from "@/hooks/use-hydrated";
import { api, ApiError, downloadFile, messageOf } from "@/lib/api-client";
import { clearDraft, readDraft } from "@/lib/draft";
import { track } from "@/modules/analytics/events";
import { previewDocument } from "@/modules/documents/preview";
import { invoiceSchema, type CustomerInput, type InvoiceInput } from "@/modules/documents/schema";
import { issuesNewNumber } from "@/modules/invoice/numbering";
import type { TemplateOption } from "@/modules/invoice/service";
import { DocumentForm } from "./document-form";
import { DocumentSheet } from "./document-sheet";
import { Section } from "./editor-parts";
import { Dock, EditorShell, printPdf, useUnsavedWarning, type EditorMessage } from "./editor-shell";
import { TemplatePicker } from "./template-picker";

export interface InvoiceEditorProps {
  /** Missing for an invoice that has not been saved yet. */
  id?: string;
  initial: InvoiceInput;
  /** The number the invoice last went out under. */
  issuedNumber?: string | null;
  past: CustomerInput[];
  templates: TemplateOption[];
  plan: { watermark: boolean; premiumTemplates: boolean; brandColor?: string; logoUrl: string | null; signatureUrl: string | null };
  /** Free invoices left this month. Null means unlimited. */
  remaining: number | null;
  hasProfile: boolean;
  justCreated?: boolean;
}

const STATUSES = [["DRAFT", "Draft"], ["ISSUED", "Issued, unpaid"], ["PAID", "Paid"], ["CANCELLED", "Cancelled"]] as const;

export function InvoiceEditor({ id, initial, issuedNumber = null, past, templates, plan, remaining, hasProfile, justCreated }: InvoiceEditorProps) {
  const router = useRouter();
  const { draft, errors, unfinished, check, setServerErrors, patch } = useDraft(initial, invoiceSchema);
  const [saved, setSaved] = useState(initial);
  const request = useRef({ body: "", key: "" });
  const [busy, setBusy] = useState<"save" | "download" | "print" | "delete" | null>(null);
  const [message, setMessage] = useState<EditorMessage>(justCreated ? { tone: "success", text: "Invoice saved. It is ready to download or print." } : null);
  const [copies, setCopies] = useState("1");

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);
  const cancelled = saved.status === "CANCELLED";
  const outOfQuota = !id && remaining === 0;
  // On Free, the server counts this as a new invoice. It has the last word.
  const newNumber = dirty && remaining !== null && issuesNewNumber(issuedNumber, draft);
  useUnsavedWarning(dirty && busy === null);

  // Typing stays quick on long invoices: the page redraws just after the field does.
  const shown = useDeferredValue(draft);
  const { view, result } = useMemo(() => previewDocument("INVOICE", shown), [shown]);

  /** Returns the invoice id once everything on screen is stored, or null if it could not be. */
  async function store(): Promise<string | null> {
    if (id && !dirty) return id;
    if (Object.keys(check()).length > 0) {
      setMessage({ tone: "error", text: "Some details need another look. They are marked in red." });
      return null;
    }
    if (id) {
      await api("PUT", `/api/invoices/${id}`, draft);
      setSaved(draft);
      return id;
    }
    // The same invoice sent twice is one request. Once it has been changed, it is a new one.
    const body = JSON.stringify(draft);
    if (request.current.body !== body) request.current = { body, key: crypto.randomUUID() };
    const created = await api<{ id: string }>("POST", "/api/invoices", draft, { "idempotency-key": request.current.key });
    track("invoice_created");
    clearDraft();
    setSaved(draft);
    return created.id;
  }

  async function run(task: "save" | "download" | "print") {
    if (busy) return;
    setBusy(task);
    setMessage(null);
    try {
      const invoiceId = await store();
      if (!invoiceId) return;
      if (task === "download") {
        await downloadFile(`/api/invoices/${invoiceId}/pdf?copies=${copies}`);
        track("pdf_downloaded", { document: "invoice" });
      }
      if (task === "print") printPdf(`/api/invoices/${invoiceId}/pdf?inline=1&copies=${copies}`);
      if (id) {
        if (task === "save") setMessage({ tone: "success", text: "Changes saved." });
        router.refresh();
      } else {
        router.replace(`/dashboard/invoices/${invoiceId}?created=1`);
        router.refresh(); // The quota in the header has changed.
      }
    } catch (cause) {
      if (cause instanceof ApiError) setServerErrors(cause.fields);
      setMessage({ tone: "error", text: messageOf(cause) });
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    setBusy("delete");
    try {
      await api("DELETE", `/api/invoices/${id}`);
      router.replace("/dashboard/invoices");
      router.refresh();
    } catch (cause) {
      setMessage({ tone: "error", text: messageOf(cause) });
      setBusy(null);
    }
  }

  const template = templates.find((option) => option.key === draft.templateKey);
  // A template from a lapsed Premium plan prints as Classic, so the preview does too.
  const printedTemplate = template?.tier === "PREMIUM" && !plan.premiumTemplates ? "classic" : draft.templateKey;

  const form = (
    <fieldset disabled={cancelled} className="min-w-0">
      <DocumentForm kind="INVOICE" draft={draft} errors={errors} view={view} result={result} past={past} sellerOpen={!draft.seller.name} onChange={patch}
        numberHint={newNumber ? `A new number counts as a new invoice. ${remaining > 0 ? `You have ${remaining} left this month.` : `You have none left this month, so go back to ${issuedNumber} to save.`}` : undefined}
        extra={<>
          <TextField label="Due date" type="date" value={draft.dueDate} min={draft.issueDate} error={errors.dueDate} onChange={(e) => patch({ dueDate: e.target.value })} />
          <SelectField label="Status" value={draft.status} hint={id && draft.status === "CANCELLED" && !cancelled ? "This cannot be undone after you save." : undefined} onChange={(e) => patch({ status: e.target.value as InvoiceInput["status"] })}>
            {STATUSES.filter(([key]) => id || key !== "CANCELLED").map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </SelectField>
        </>}>
        <Section title="Template">
          <TemplatePicker templates={templates} value={draft.templateKey} unlocked={plan.premiumTemplates} keep={saved.templateKey} color={plan.brandColor} onChange={(templateKey) => patch({ templateKey })} />
          {!plan.premiumTemplates && <p className="mt-3 text-sm">Premium also takes off the watermark. <UpgradeLink location="editor" href="/dashboard/billing" className="prose-link">See Premium</UpgradeLink></p>}
        </Section>
      </DocumentForm>
    </fieldset>
  );

  return (
    <div>
      <PageHead title={id ? `Invoice ${saved.number}` : "New invoice"} note={id && saved.customer.name}>
        {!id && remaining !== null && <p className="num text-sm">{remaining} of your free invoices left this month</p>}
        {id && <ConfirmButton size="sm" variant="danger" busy={busy === "delete"} label={<><Icon name="trash" /> Delete</>} title={`Delete invoice ${saved.number}?`} confirmLabel="Delete invoice" onConfirm={() => void remove()}
          body="It will be gone for good. If a customer already has this invoice, set its status to Cancelled instead, so your numbering stays complete." />}
      </PageHead>
      <div className="mb-6 grid gap-3 empty:hidden">
        {outOfQuota && <Notice tone="warning">You have used every free invoice for this month. <UpgradeLink location="editor" href="/dashboard/billing" className="underline">Get Premium</UpgradeLink> for unlimited invoices, or come back on the 1st.</Notice>}
        {cancelled && <Notice>This invoice is cancelled and can no longer be edited. You can still download it.</Notice>}
        {!hasProfile && !id && <Notice>Save your details once in your <Link href="/dashboard/business" className="underline">business profile</Link> and every new invoice starts with them.</Notice>}
      </div>
      <EditorShell
        form={form}
        preview={<DocumentSheet view={view} templateKey={printedTemplate} watermark={plan.watermark} brandColor={plan.brandColor} logoUrl={plan.logoUrl} signatureUrl={plan.signatureUrl} />}
        above={<>
          <p className="text-sm">{copies === "3" ? "Marked for the recipient, the transporter and you." : "The page your customer gets."}</p>
          <div className="w-32"><SelectField bare label="Copies in the PDF" value={copies} onChange={(e) => setCopies(e.target.value)}><option value="1">1 copy</option><option value="3">3 copies</option></SelectField></div>
        </>}
        actions={
          <Dock label="Grand total" total={view.grandTotal.value} unfinished={unfinished} done={!id ? "Ready to save" : !dirty ? "Saved" : newNumber && remaining > 0 ? "Uses 1 free invoice" : "Not saved yet"} check={check} message={message}>
            {id && <Button variant="quiet" busy={busy === "print"} disabled={busy !== null} onClick={() => void run("print")}><Icon name="print" /><span className="max-sm:sr-only">Print</span></Button>}
            <Button variant="quiet" busy={busy === "download"} disabled={outOfQuota || busy !== null} onClick={() => void run("download")}><Icon name="download" /><span className="max-sm:sr-only">{id && !dirty ? "Download PDF" : "Save and download"}</span></Button>
            {!cancelled && <Button busy={busy === "save"} disabled={outOfQuota || (Boolean(id) && !dirty) || busy !== null} onClick={() => void run("save")}>{id ? "Save changes" : "Save invoice"}</Button>}
          </Dock>
        }
      />
    </div>
  );
}

/** The new-invoice editor, started from a tool's draft when the visitor came from one. */
export function NewInvoiceEditor({ fromDraft, ...props }: InvoiceEditorProps & { fromDraft: boolean }) {
  const hydrated = useHydrated();
  const draft = useMemo(() => (hydrated && fromDraft ? readDraft() : null), [hydrated, fromDraft]);
  if (!draft) return <InvoiceEditor {...props} />;
  // The saved business profile wins over whatever was typed into a public tool.
  const { seller, payment, signatoryName, ...rest } = draft;
  const initial = { ...props.initial, ...rest, ...(!props.hasProfile && { ...(seller && { seller }), ...(payment && { payment }), ...(signatoryName !== undefined && { signatoryName }) }) };
  return <InvoiceEditor key="draft" {...props} initial={initial} />;
}
