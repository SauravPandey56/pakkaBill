"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { DocumentSheet } from "@/components/invoice/document-sheet";
import { PaymentFields, Section, SellerFields } from "@/components/invoice/editor-parts";
import { useUnsavedWarning } from "@/components/invoice/editor-shell";
import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/feedback";
import { TextAreaField, TextField } from "@/components/ui/field";
import { useDraft } from "@/hooks/use-draft";
import { api, ApiError, messageOf, uploadFile } from "@/lib/api-client";
import { businessSchema, type BusinessInput } from "@/modules/business/schema";
import { blankInvoice } from "@/modules/documents/blank";
import { previewDocument } from "@/modules/documents/preview";
import { SAMPLE_INVOICE } from "@/modules/documents/sample";

const MAX_BYTES = 1024 * 1024;

function AssetField({ kind, label, hint, version, locked = false }: { kind: "logo" | "signature"; label: string; hint: string; version?: number; locked?: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      router.refresh();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  function choose(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_BYTES || !["image/png", "image/jpeg"].includes(file.type)) return setError("Upload a PNG or JPEG image under 1 MB.");
    void change(() => uploadFile(`/api/business/assets/${kind}`, file));
  }
  return (
    <div>
      <p className="font-semibold text-ink">{label}</p>
      <p className="text-sm text-muted">{hint}</p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <div className="rounded-control border border-rule bg-sheet grid h-24 w-44 place-items-center p-3">
          {/* The image is private to this session, so the image optimiser cannot fetch it. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {version ? <img src={`/api/business/assets/${kind}?v=${version}`} alt={`Your ${kind}`} className="max-h-full max-w-full object-contain" /> : <span className="text-sm text-muted">None yet</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          <input ref={input} type="file" accept="image/png,image/jpeg" className="sr-only" tabIndex={-1} aria-label={`Choose a ${kind}`} onChange={(e) => choose(e.target.files?.[0])} />
          <Button variant="quiet" size="sm" busy={busy} disabled={locked} onClick={() => input.current?.click()}>{version ? `Replace ${kind}` : `Upload ${kind}`}</Button>
          {version && <Button variant="plain" size="sm" disabled={busy} onClick={() => void change(() => api("DELETE", `/api/business/assets/${kind}`))}>Remove</Button>}
        </div>
      </div>
      {locked && <p className="mt-2 text-sm">Your logo on invoices is part of <Link href="/dashboard/billing" className="prose-link">Premium</Link>.</p>}
      {error && <p role="alert" className="mt-2 text-sm font-semibold text-error">{error}</p>}
    </div>
  );
}

const EMPTY: BusinessInput = {
  name: "", address: "", stateCode: "", gstin: "", email: "", phone: "", bankName: "", accountName: "", accountNumber: "", ifsc: "", upiId: "",
  signatoryName: "", invoicePrefix: "INV-", defaultTerms: "", defaultNotes: "", brandColor: "",
};

export function BusinessForm({ business, assets, branding }: { business: BusinessInput | null; assets: { LOGO?: number; SIGNATURE?: number }; branding: boolean }) {
  const router = useRouter();
  const { draft, errors, check, setServerErrors, patch } = useDraft<BusinessInput>(business ?? EMPTY, businessSchema);
  const [saved, setSaved] = useState(draft);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  useUnsavedWarning(dirty && !busy);
  // The invoice editor names these fields under "seller" and "payment".
  const nested = Object.fromEntries(Object.entries(errors).flatMap(([key, value]) => [[`seller.${key}`, value], [`payment.${key}`, value]]));

  // The letterhead as it will print, on a made-up sale.
  const view = useMemo(() => {
    const filled = blankInvoice({ business: { ...draft, name: draft.name || "Your business" }, number: `${draft.invoicePrefix}0001`, today: SAMPLE_INVOICE.issueDate });
    return previewDocument("INVOICE", { ...filled, customer: SAMPLE_INVOICE.customer, items: SAMPLE_INVOICE.items }).view;
  }, [draft]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (Object.keys(check()).length > 0) {
      setMessage({ tone: "error", text: "Some details need another look. They are marked in red." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await api("PUT", "/api/business", draft);
      setSaved(draft);
      setMessage({ tone: "success", text: "Saved. New invoices will start with these details." });
      router.refresh();
    } catch (cause) {
      if (cause instanceof ApiError) setServerErrors(cause.fields);
      setMessage({ tone: "error", text: messageOf(cause) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] xl:gap-10">
      <form onSubmit={(event) => void onSubmit(event)} noValidate className="grid gap-5">
        <Section title="Business"><SellerFields value={draft} errors={nested} onChange={patch} /></Section>
        <Section title="How customers pay you">
          <p className="-mt-2 mb-4 text-sm text-muted">Printed on your invoices. Leave out anything you do not want shown.</p>
          <PaymentFields value={draft} errors={nested} onChange={patch} />
        </Section>
        <Section title="On every new invoice">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Invoice number starts with" value={draft.invoicePrefix} maxLength={10} spellCheck={false} error={errors.invoicePrefix} hint="Used for the first invoice of each financial year." onChange={(e) => patch({ invoicePrefix: e.target.value })} />
            <TextField label="Signatory name" value={draft.signatoryName} maxLength={80} error={errors.signatoryName} onChange={(e) => patch({ signatoryName: e.target.value })} />
            <TextField label="Payment terms" value={draft.defaultTerms} maxLength={300} placeholder="Due in 15 days" error={errors.defaultTerms} onChange={(e) => patch({ defaultTerms: e.target.value })} className="sm:col-span-2" />
            <TextAreaField label="Notes" value={draft.defaultNotes} maxLength={1000} error={errors.defaultNotes} onChange={(e) => patch({ defaultNotes: e.target.value })} className="sm:col-span-2" />
          </div>
        </Section>
        <Section title="Logo, colour and signature">
          <div className="grid gap-8">
            <AssetField kind="logo" label="Logo" hint="PNG or JPEG, under 1 MB. A wide image fits best." version={assets.LOGO} locked={!branding} />
            <div>
              <p className="font-semibold text-ink" id="brand-colour">Brand colour</p>
              <p className="text-sm text-muted">Used on headings and lines in your PDF.</p>
              <div className="mt-3 flex items-center gap-3">
                <input type="color" aria-labelledby="brand-colour" value={draft.brandColor || "#1c2136"} disabled={!branding} onChange={(e) => patch({ brandColor: e.target.value })} className="h-11 w-16 rounded-control border border-edge bg-sheet p-1" />
                <span className="num text-sm">{draft.brandColor || "Standard ink"}</span>
                {draft.brandColor && <Button variant="plain" size="sm" onClick={() => patch({ brandColor: "" })}>Use standard ink</Button>}
              </div>
              {errors.brandColor && <p className="mt-2 text-sm font-semibold text-error">{errors.brandColor}</p>}
              {!branding && <p className="mt-2 text-sm">Your own colour is part of <Link href="/dashboard/billing" className="prose-link">Premium</Link>.</p>}
            </div>
            <AssetField kind="signature" label="Signature" hint="A photo or scan of your signature on white paper." version={assets.SIGNATURE} />
          </div>
        </Section>
        <div className="glass sticky bottom-4 z-100 rounded-card px-4 py-3 shadow-float sm:px-6">
          <div aria-live="polite" className="mb-3 empty:hidden">{message && <Notice tone={message.tone}>{message.text}</Notice>}</div>
          <div className="flex items-center gap-4"><Button type="submit" busy={busy} disabled={!dirty}>Save details</Button><p className="text-sm">{dirty ? "Not saved yet" : business ? "All saved" : "Nothing filled in yet"}</p></div>
        </div>
      </form>
      <aside aria-label="Your bill" className="sticky top-8 max-xl:hidden">
        <DocumentSheet view={view} brandColor={(branding && draft.brandColor) || undefined} logoUrl={branding && assets.LOGO ? `/api/business/assets/logo?v=${assets.LOGO}` : null} signatureUrl={assets.SIGNATURE ? `/api/business/assets/signature?v=${assets.SIGNATURE}` : null} />
        <p className="mt-3 text-sm">How your bills will start. The sale is made up.</p>
      </aside>
    </div>
  );
}
