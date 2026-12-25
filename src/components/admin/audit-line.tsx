import { Tag } from "@/components/ui/feedback";
import { formatInstant } from "@/lib/dates";
import type { listAuditLogs } from "@/modules/admin/service";
import { auditLabel } from "@/modules/admin/audit-labels";

export type AuditRow = Awaited<ReturnType<typeof listAuditLogs>>["logs"][number];
const time = new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
export const when = (date: Date) => `${formatInstant(date)}, ${time.format(date)}`;

export function AuditTag({ action }: { action: string }) {
  const [label, tone] = auditLabel(action);
  return <Tag tone={tone}>{label}</Tag>;
}

/** Payments reported by Razorpay and logins that failed have no account behind them. */
export const actorOf = (log: AuditRow) => log.actor?.email ?? "System or a visitor";
/** Whom it was done to, and by whom when that is someone else. */
const people = (log: AuditRow) => (log.targetEmail && log.targetEmail !== log.actor?.email ? `${log.targetEmail}, by ${log.actor?.email ?? "the server"}` : actorOf(log));

/** The latest entries as a short list, for the summary page. */
export function AuditFeed({ logs, empty }: { logs: AuditRow[]; empty: string }) {
  if (logs.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ol className="grid divide-y divide-rule">
      {logs.map((log) => (
        <li key={log.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0">
          <AuditTag action={log.action} />
          <span className="num text-sm text-muted">{when(log.createdAt)}</span>
          <span className="basis-full text-sm wrap-anywhere">{people(log)}</span>
        </li>
      ))}
    </ol>
  );
}
