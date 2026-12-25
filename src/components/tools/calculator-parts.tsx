"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { openInEditor, type InvoiceDraft } from "@/lib/draft";
import { formatINR, formatScaled, trimDecimal } from "@/lib/money";
import { track } from "@/modules/analytics/events";
import { BLANK_ITEM } from "@/modules/documents/blank";
import type { ItemInput } from "@/modules/documents/schema";

/** What to show under an amount field. A blank field is waiting, not wrong. */
export const amountError = (typed: string, paise: bigint | null) => (paise === null && typed.trim() ? "Enter an amount like 1500 or 1500.50" : undefined);

/** "1850n" becomes "18.5%". */
export const percentLabel = (scaled: bigint | null) => (scaled === null ? "Not defined" : `${trimDecimal(formatScaled(scaled, 2))}%`);

/** A figure in the working. It stays blank until there is an answer, so an unfinished sum never reads as zero. */
export const figure = (ready: boolean, paise: bigint) => (ready ? formatINR(paise) : "\u00a0");

/** Counts one use of a calculator per visit, the first time a value changes. */
export function useToolUse(tool: string, ...values: unknown[]) {
  const state = JSON.stringify(values);
  const first = useRef(state);
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current || state === first.current) return;
    sent.current = true;
    track("tool_used", { tool });
  }, [state, tool]);
}

export function CopyButton({ text, label = "Copy result", disabled }: { text: string; label?: string; disabled?: boolean }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2500);
  }
  return <Button variant="quiet" disabled={disabled} onClick={() => void copy()}><Icon name={state === "copied" ? "check" : "copy"} /><span aria-live="polite">{state === "copied" ? "Copied" : state === "failed" ? "Your browser blocked copying" : label}</span></Button>;
}

/** Carries a worked-out line to the invoice editor, or copies or prints the result. */
export function ResultActions({ ready, rows, item, draft }: { ready: boolean; rows: [string, string][]; item: Partial<ItemInput>; draft?: InvoiceDraft }) {
  const makeInvoice = () => openInEditor({ ...draft, items: [{ ...BLANK_ITEM, ...item }] });
  return (
    <div className="no-print flex flex-wrap gap-2">
      <Button disabled={!ready} onClick={makeInvoice}>Put this on an invoice</Button>
      <CopyButton disabled={!ready} text={rows.map((row) => row.join(": ")).join("\n")} />
      <PrintButton disabled={!ready} />
    </div>
  );
}

/** Prints the page. Everything but the title and the result is marked no-print. */
export const PrintButton = ({ disabled }: { disabled?: boolean }) => <Button variant="quiet" disabled={disabled} onClick={() => print()}><Icon name="print" /> Print</Button>;

/** The white ticket a calculator sits on, raised into the yellow header above it. */
export const Ticket = ({ className = "", children }: { className?: string; children: ReactNode }) => (
  <div className={`relative z-10 rounded-leaf border-[1.5px] border-ink bg-sheet [print-color-adjust:exact] ${className}`}>{children}</div>
);

/** The answer, set large. While a field is blank or wrong it says what is needed, never a made-up zero. */
export function Answer({ label, value, waiting }: { label: string; value: string; waiting?: string | false }) {
  return (
    <div aria-live="polite" aria-atomic="true">
      <p className="font-semibold text-ink">{label}</p>
      <p className={`mt-1 flex min-h-[1.05em] items-end leading-none ${value.length > 14 ? "text-section max-sm:text-title" : "text-section"} ${waiting ? "text-muted" : "num font-extrabold text-ink"}`} style={waiting ? undefined : { fontStretch: "80%" }}>
        {waiting ? <span className="text-lead leading-tight">{waiting}</span> : value}
      </p>
    </div>
  );
}

export interface Share { label: string; value: bigint; tone: string }

/** A bar split to scale. Decorative: the same figures always stand beside it as text. */
export function ShareBar({ shares, total, className = "h-14" }: { shares: Share[]; total: bigint; className?: string }) {
  const blocks = shares.map((share, i) => {
    const end = shares.slice(0, i + 1).reduce((sum, { value }) => sum + value, 0n);
    return { ...share, end: total > 0n ? Number((end * 10_000n) / total) / 100 : 0 };
  });
  return (
    <div aria-hidden="true" className={`relative overflow-hidden border-[1.5px] border-ink bg-leaf ${className}`}>
      {blocks.reverse().map((block) => <span key={block.label} className={`share ${block.tone}`} style={{ transform: `translateX(${block.end - 100}%)` }} />)}
    </div>
  );
}

export const Swatch = ({ tone }: { tone: string }) => <span aria-hidden="true" className={`size-4 shrink-0 border-[1.5px] border-ink ${tone}`} />;
