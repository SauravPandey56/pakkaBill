import type { Metadata } from "next";
import { StatusFilter } from "@/components/admin/status-filter";
import { SyncButton } from "@/components/admin/user-actions";
import { PageHead } from "@/components/ui/card";
import { EmptyState, Tag } from "@/components/ui/feedback";
import { Pagination } from "@/components/ui/pagination";
import type { SubscriptionStatus } from "@/generated/prisma/enums";
import { formatInstant } from "@/lib/dates";
import { listSubscriptions } from "@/modules/admin/service";
import { accountLabel } from "@/modules/auth/admin-username";
import { adminBase, requirePageAdmin, type AdminParams } from "@/modules/auth/session";
import { SUBSCRIPTION_LABELS } from "@/modules/subscription/labels";

export const metadata: Metadata = { title: "Subscriptions" };

export default async function AdminSubscriptionsPage({ params, searchParams }: { params: AdminParams; searchParams: Promise<{ status?: string; page?: string }> }) {
  await requirePageAdmin(params);
  const query = await searchParams;
  const status = query.status && Object.hasOwn(SUBSCRIPTION_LABELS, query.status) ? (query.status as SubscriptionStatus) : undefined;
  const { subscriptions, total, page, pages } = await listSubscriptions({ status, page: Number(query.page) || 1 });
  return (
    <>
      <PageHead title="Subscriptions" />
      <div className="card p-4 sm:p-6">
      <StatusFilter labels={SUBSCRIPTION_LABELS} value={status} />
      {subscriptions.length === 0 ? <EmptyState title="No subscriptions here">They appear as soon as someone opens the payment window.</EmptyState> : (
        <>
            <table className="table">
              <thead><tr><th scope="col">User</th><th scope="col">Status</th><th scope="col" className="max-xl:hidden">Started</th><th scope="col" className="max-md:hidden">Paid until</th><th scope="col" className="max-xl:hidden">Razorpay ID</th><th scope="col" className="text-right!">Refresh</th></tr></thead>
              <tbody>
                {subscriptions.map((row) => (
                  <tr key={row.id}>
                    <td className="wrap-anywhere">{accountLabel(row.user)}<span className="num block text-xs text-muted xl:hidden"><span className="md:hidden">{row.currentPeriodEnd ? `Paid until ${formatInstant(row.currentPeriodEnd)}` : "Not paid"}. </span>Started {formatInstant(row.createdAt)}, {row.providerSubscriptionId}</span></td>
                    <td><Tag tone={SUBSCRIPTION_LABELS[row.status][1]}>{SUBSCRIPTION_LABELS[row.status][0]}</Tag>{row.cancelAtPeriodEnd && row.status === "ACTIVE" && <span className="block text-sm text-muted">Ends with this period</span>}</td>
                    <td className="num whitespace-nowrap max-xl:hidden">{formatInstant(row.createdAt)}</td>
                    <td className="num whitespace-nowrap max-md:hidden">{row.currentPeriodEnd ? formatInstant(row.currentPeriodEnd) : "Not paid"}</td>
                    <td className="num max-xl:hidden">{row.providerSubscriptionId}</td>
                    <td className="py-1.5! text-right"><SyncButton id={row.id} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          <Pagination page={page} pages={pages} total={total} noun="subscription" path={`${adminBase()}/subscriptions`} query={{ status }} />
        </>
      )}
      </div>
    </>
  );
}
