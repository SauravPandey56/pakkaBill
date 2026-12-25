"use client";

import { useState, type ReactNode } from "react";
import { z } from "zod";
import { details, Dock, printPdf, type EditorMessage } from "@/components/invoice/editor-shell";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { ApiError, fetchFile, messageOf, saveFile } from "@/lib/api-client";
import { track } from "@/modules/analytics/events";
import { toolDocumentSchema, type ToolDocument } from "@/modules/documents/schema";

type Kind = ToolDocument["kind"];

const NAMES = {
  QUOTATION: { document: "quotation", tool: "quotation-generator" },
  PROFORMA: { document: "proforma", tool: "proforma-invoice-generator" },
  CHALLAN: { document: "challan", tool: "delivery-challan-generator" },
  RECEIPT: { document: "receipt", tool: "receipt-generator" },
} as const;

/** Validates one kind of document with the server's schema, without the envelope around it. */
export const schemaFor = (kind: Kind) => z.unknown().superRefine((data, ctx) => {
  const parsed = toolDocumentSchema.safeParse({ kind, data });
  if (!parsed.success) parsed.error.issues.forEach((issue) => ctx.addIssue({ code: "custom", message: issue.message, path: issue.path.slice(1) as (string | number)[] }));
});

/** The API names fields "data.items.0.name"; the form knows them without the prefix. */
const stripData = (fields: Record<string, string>) => Object.fromEntries(Object.entries(fields).map(([key, value]) => [key.replace(/^data\./, ""), value]));

/** Runs a tool's download or print: check the form, make the PDF, say what happened. */
export function useToolPdf(kind: Kind, form: { draft: object; check: () => Record<string, string>; setServerErrors: (errors: Record<string, string>) => void }) {
  const [busy, setBusy] = useState<"download" | "print" | null>(null);
  const [message, setMessage] = useState<EditorMessage>(null);

  /** True when every field is right. If not, marks them, says so and goes to the first. */
  function complete(then: string): boolean {
    const count = Object.keys(form.check()).length;
    if (count === 0) return true;
    setMessage({ tone: "error", text: `Fill in the ${details(count)} marked in red, then ${then}.` });
    return false;
  }

  async function run(task: "download" | "print") {
    if (!complete(`${task} again`)) return;
    setBusy(task);
    setMessage(null);
    try {
      const { blob, name } = await fetchFile("/api/tools/document", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, data: form.draft }) });
      if (task === "print") printPdf(URL.createObjectURL(blob));
      else {
        saveFile(blob, name);
        track("pdf_downloaded", { document: NAMES[kind].document });
        setMessage({ tone: "success", text: "Your PDF is downloaded. Nothing you typed was stored." });
      }
      track("tool_used", { tool: NAMES[kind].tool });
    } catch (cause) {
      if (cause instanceof ApiError) form.setServerErrors(stripData(cause.fields));
      setMessage({ tone: "error", text: messageOf(cause) });
    } finally {
      setBusy(null);
    }
  }
  return { busy, message, check: form.check, complete, run };
}

export function ToolBar({ label, total, unfinished, pdf }: { label: string; total: string; unfinished: number; pdf: ReturnType<typeof useToolPdf> }) {
  return (
    <Dock label={label} total={total} unfinished={unfinished} done="Ready to download" check={pdf.check} message={pdf.message}>
      <Button variant="quiet" className="max-sm:hidden" busy={pdf.busy === "print"} disabled={pdf.busy !== null} onClick={() => void pdf.run("print")}><Icon name="print" /> Print</Button>
      <Button busy={pdf.busy === "download"} disabled={pdf.busy !== null} onClick={() => void pdf.run("download")}><Icon name="download" /> Download PDF</Button>
    </Dock>
  );
}

/** The page on its desk, with whatever this kind of document needs above it. */
export const Desk = ({ top, children }: { top?: ReactNode; children: ReactNode }) => (
  <div className="rounded-card bg-leaf p-3 sm:p-5">
    {top && <div className="mb-3 sm:mb-5">{top}</div>}
    {children}
    <p className="mt-3 text-sm">Free PDFs carry this watermark.</p>
  </div>
);
