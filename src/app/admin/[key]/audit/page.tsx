import type { Metadata } from "next";
import Link from "next/link";
import { actorOf, AuditTag, when, type AuditRow } from "@/components/admin/audit-line";
import { PageHead } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { Strip } from "@/components/ui/strip";
import { Pagination } from "@/components/ui/pagination";
import { AUDIT_GROUPS, type AuditGroup } from "@/modules/admin/audit-labels";
import { listAuditLogs } from "@/modules/admin/service";
import { adminBase, requirePageAdmin, type AdminParams } from "@/modules/auth/session";

export const metadata: Metadata = { title: "Audit log" };

/** What changed, as short pairs. Invoice entries are the customer's own business, so their numbers and amounts stay hidden here. */
function details({ action, metadata }: AuditRow): string {
  if (action.startsWith("invoice.") || !metadata || typeof metadata !== "object") return "";
  const flat = (value: object, prefix = ""): string[] => Object.entries(value).flatMap(([key, item]) => (item && typeof item === "object" ? flat(item, `${prefix}${key} `) : [`${prefix}${key}: ${String(item)}`]));
  return flat(metadata).join(", ");
}

export default async function AdminAuditPage({ params, searchParams }: { params: AdminParams; searchParams: Promise<{ group?: string; page?: string }> }) {
  await requirePageAdmin(params);
  const query = await searchParams;
  const group = query.group && Object.hasOwn(AUDIT_GROUPS, query.group) ? (query.group as AuditGroup) : undefined;
  const { logs, total, page, pages } = await listAuditLogs({ group, page: Number(query.page) || 1 });
  const path = `${adminBase()}/audit`;
  return (
    <>
      <PageHead title="Audit log" note="Changes to accounts, subscriptions, payments and issued invoices, newest first, in Indian time. Entries cannot be edited here." />
      <div className="card">
        <Strip current={group ?? ""} aria-label="Kind of entry" className="gap-1 border-b border-rule px-3 sm:px-4">
          {[[undefined, "Everything"] as const, ...Object.entries(AUDIT_GROUPS)].map(([key, label]) => (
            <Link key={label} href={key ? `${path}?group=${key}` : path} aria-current={group === key ? "page" : undefined} className="inline-flex min-h-12 items-center whitespace-nowrap border-b-[3px] border-transparent px-3 pt-1 text-sm font-semibold text-body hover:text-ink aria-[current=page]:border-ink aria-[current=page]:text-ink">{label}</Link>
          ))}
        </Strip>
        <div className="px-4 pb-5 pt-3 sm:px-6">
          {logs.length === 0 ? <EmptyState title="Nothing recorded yet">Entries are written here as things happen.</EmptyState> : (
            <>
                <table className="table">
                  <thead><tr><th scope="col" className="max-md:hidden">When</th><th scope="col">What</th><th scope="col" className="max-md:hidden">Who</th><th scope="col">On</th><th scope="col" className="max-xl:hidden">Details</th></tr></thead>
                  <tbody>
                    {logs.map((log) => (
                      <tr key={log.id}>
                        <td className="num whitespace-nowrap max-md:hidden">{when(log.createdAt)}</td>
                        <td><AuditTag action={log.action} /><span className="mt-1 block text-xs text-muted wrap-anywhere">{log.action}</span><span className="mt-1.5 block text-sm wrap-anywhere md:hidden"><span className="num block">{when(log.createdAt)}</span>{actorOf(log)}</span></td>
                        <td className="wrap-anywhere max-md:hidden">{actorOf(log)}</td>
                        <td className="wrap-anywhere"><span className="block font-semibold text-ink">{log.targetEmail ?? log.targetType}</span><span className="num block text-xs text-muted">{log.targetId}</span><span className="num mt-1.5 block text-xs xl:hidden">{details(log)}</span></td>
                        <td className="num max-w-80 text-sm wrap-anywhere max-xl:hidden">{details(log)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              <Pagination page={page} pages={pages} total={total} noun="entry" plural="entries" path={path} query={{ group }} />
            </>
          )}
        </div>
      </div>
    </>
  );
}
