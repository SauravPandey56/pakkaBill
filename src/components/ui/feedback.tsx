import type { ReactNode } from "react";
import { Icon } from "./icons";

/** A message about the page or form. Errors interrupt screen readers; the rest wait their turn. */
export function Notice({ tone = "info", children }: { tone?: "info" | "error" | "success" | "warning"; children: ReactNode }) {
  const styles = { info: "bg-leaf text-ink", error: "bg-error-pale text-error", success: "bg-success-pale text-success", warning: "bg-canary-pale text-ink" }[tone];
  return (
    <div role={tone === "error" ? "alert" : "status"} className={`flex items-start gap-2.5 rounded-control px-4 py-3 text-sm font-semibold ${styles}`}>
      {tone !== "info" && <Icon name={tone === "success" ? "check" : "alert"} className="mt-px size-5" />}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

const TONES = { neutral: "bg-leaf text-ink", good: "bg-success-pale text-success", warn: "bg-canary-pale text-ink", bad: "bg-error-pale text-error" } as const;

export const Tag = ({ tone = "neutral", children }: { tone?: keyof typeof TONES; children: ReactNode }) => (
  <span className={`inline-block whitespace-nowrap rounded-[4px] px-2 pt-0.5 text-xs font-semibold ${TONES[tone]}`}>{children}</span>
);

const INVOICE_STATUS = {
  DRAFT: ["Draft", "neutral"], ISSUED: ["Unpaid", "warn"], PAID: ["Paid", "good"], CANCELLED: ["Cancelled", "bad"],
} as const;
export function InvoiceStatusTag({ status, overdue = false }: { status: keyof typeof INVOICE_STATUS; overdue?: boolean }) {
  const [label, tone] = INVOICE_STATUS[status];
  return overdue && status === "ISSUED" ? <Tag tone="bad">Overdue</Tag> : <Tag tone={tone}>{label}</Tag>;
}

export function EmptyState({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-start gap-x-10 gap-y-5 p-6 sm:flex-row sm:items-center sm:p-10">
      {/* A fresh page in the book: the ruled lines are there, the writing is not. */}
      <svg viewBox="0 0 96 104" aria-hidden="true" className="w-20 shrink-0 sm:w-28">
        <path d="M22 14h64v84H22z" className="fill-canary stroke-ink" strokeWidth="1.5" /><path d="M15 9h64v84H15z" className="fill-pink stroke-ink" strokeWidth="1.5" /><path d="M8 4h64v84H8z" className="fill-sheet stroke-ink" strokeWidth="1.5" />
        <path d="M16 16h22M16 32h48M16 42h48M16 52h48" className="stroke-rule" strokeWidth="3" /><path d="M44 70h20" className="stroke-ink" strokeWidth="3" />
      </svg>
      <div className="flex flex-col items-start gap-3">
        <h2 className="title">{title}</h2>
        <p className="max-w-[55ch]">{children}</p>
        {action}
      </div>
    </div>
  );
}

export const Skeleton = ({ className }: { className: string }) => <div aria-hidden="true" className={`skeleton ${className}`} />;

/** Skeleton for a page that is mostly a table. */
export function TablePageSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading</span>
      <Skeleton className="mb-7 h-9 w-48" />
      <div className="card p-5 sm:p-6">
        <Skeleton className="h-11 w-full max-w-lg" />
        {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="mt-4 h-10 w-full" />)}
      </div>
    </div>
  );
}

/** Skeleton for the two summary pages, in the shape of the cards to come. */
export function SummarySkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading</span>
      <Skeleton className="mb-7 h-9 w-48" />
      <div className="grid gap-5 xl:grid-cols-12">
        {["h-64 xl:col-span-5", "h-64 xl:col-span-3", "h-64 xl:col-span-4", "h-28 xl:col-span-12", "h-96 xl:col-span-8", "h-96 xl:col-span-4"].map((shape) => <Skeleton key={shape} className={`rounded-card! ${shape}`} />)}
      </div>
    </div>
  );
}
