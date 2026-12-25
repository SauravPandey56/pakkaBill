import type { Metadata } from "next";
import { StatusFilter } from "@/components/admin/status-filter";
import { PageHead } from "@/components/ui/card";
import { EmptyState, Tag } from "@/components/ui/feedback";
import { Pagination } from "@/components/ui/pagination";
import type { PaymentStatus } from "@/generated/prisma/enums";
import { formatInstant } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { listPayments } from "@/modules/admin/service";
import { accountLabel } from "@/modules/auth/admin-username";
import { adminBase, requirePageAdmin, type AdminParams } from "@/modules/auth/session";
import { methodLabel, PAYMENT_LABELS, refundNote } from "@/modules/subscription/labels";

export const metadata: Metadata = { title: "Payments" };

export default async function AdminPaymentsPage({ params, searchParams }: { params: AdminParams; searchParams: Promise<{ status?: string; page?: string }> }) {
  await requirePageAdmin(params);
  const query = await searchParams;
  const status = query.status && Object.hasOwn(PAYMENT_LABELS, query.status) ? (query.status as PaymentStatus) : undefined;
  const { payments, total, page, pages } = await listPayments({ status, page: Number(query.page) || 1 });
  return (
    <>
      <PageHead title="Payments" />
      <div className="card p-4 sm:p-6">
      <StatusFilter labels={PAYMENT_LABELS} value={status} />
      {payments.length === 0 ? <EmptyState title="No payments here">Payments are recorded when Razorpay reports them.</EmptyState> : (
        <>
            <table className="table">
              <thead><tr><th scope="col" className="max-md:hidden">Date</th><th scope="col">User</th><th scope="col">Status</th><th scope="col" className="max-xl:hidden">Method</th><th scope="col" className="max-xl:hidden">Razorpay ID</th><th scope="col" className="text-right!">Amount</th></tr></thead>
              <tbody>
                {payments.map((row) => (
                  <tr key={row.id}>
                    <td className="num whitespace-nowrap max-md:hidden">{formatInstant(row.paidAt ?? row.createdAt)}</td>
                    <td className="wrap-anywhere">{accountLabel(row.user)}<span className="num block text-xs text-muted xl:hidden"><span className="md:hidden">{formatInstant(row.paidAt ?? row.createdAt)}, </span>{methodLabel(row.method)}, {row.providerPaymentId}</span></td>
                    <td><Tag tone={PAYMENT_LABELS[row.status][1]}>{PAYMENT_LABELS[row.status][0]}</Tag>{row.errorDescription && <span className="mt-1 block max-w-72 text-sm text-muted">{row.errorDescription}</span>}{refundNote(row) && <span className="num mt-1 block text-sm text-muted">{refundNote(row)}</span>}</td>
                    <td className="max-xl:hidden">{methodLabel(row.method)}</td>
                    <td className="num max-xl:hidden">{row.providerPaymentId}</td>
                    <td className="num whitespace-nowrap text-right font-semibold text-ink">{row.currency === "INR" ? formatINR(BigInt(row.amountPaise)) : `${row.currency} ${row.amountPaise / 100}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          <Pagination page={page} pages={pages} total={total} noun="payment" path={`${adminBase()}/payments`} query={{ status }} />
        </>
      )}
      </div>
    </>
  );
}
