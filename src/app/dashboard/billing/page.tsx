import type { Metadata } from "next";
import Link from "next/link";
import { ManageSubscription, SubscribeButton } from "@/components/billing/billing-actions";
import { QuotaLeaves } from "@/components/dashboard/app-header";
import { Card, PageHead } from "@/components/ui/card";
import { Notice, Tag } from "@/components/ui/feedback";
import { Icon } from "@/components/ui/icons";
import { PREMIUM_PRICE_LABEL } from "@/config/plans";
import { formatInstant } from "@/lib/dates";
import { getDb } from "@/lib/db";
import { razorpayConfigured } from "@/lib/env";
import { formatINR } from "@/lib/money";
import { requirePageUser } from "@/modules/auth/session";
import { getUsage } from "@/modules/invoice/quota";
import { methodLabel, PAYMENT_LABELS, refundNote, SUBSCRIPTION_LABELS } from "@/modules/subscription/labels";
import { getBilling, refundThatEndedPremium } from "@/modules/subscription/service";

export const metadata: Metadata = { title: "Billing" };

export default async function BillingPage() {
  const user = await requirePageUser("/dashboard/billing");
  const db = await getDb();
  const [{ entitlements, subscription, payments }, used, refund] = await Promise.all([getBilling(user.id), getUsage(db, user.id), refundThatEndedPremium(user.id)]);
  const premium = entitlements.plan === "PREMIUM";
  const until = entitlements.paidUntil && formatInstant(entitlements.paidUntil);
  const renewing = subscription !== null && ["AUTHENTICATED", "ACTIVE", "PENDING"].includes(subscription.status) && !subscription.cancelAtPeriodEnd;
  const limit = entitlements.monthlyInvoiceLimit;
  const upgrade = !renewing && !premium;

  return (
    <>
      <PageHead title="Billing" />
      <div className="grid items-start gap-5 lg:grid-cols-12">
        <Card className={upgrade ? "lg:col-span-5" : "lg:col-span-12"}>
          <div className={`grid gap-x-10 gap-y-6 ${upgrade ? "" : "md:grid-cols-[minmax(0,1fr)_auto] md:items-end"}`}>
            <div>
              <h2 className="title">{premium ? "You are on Premium" : "You are on Free"}</h2>
              {premium
                ? <p className="mt-3">{renewing ? `${PREMIUM_PRICE_LABEL} a month. Renews on ${until}.` : `Ends on ${until}. You will not be charged again.`}</p>
                : <p className="num mt-3">{Math.max(0, (limit ?? 0) - used)} of {limit} free invoices left this month. You get {limit} new ones on the 1st.</p>}
              {limit !== null && <div className="mt-4"><QuotaLeaves used={Math.min(used, limit)} limit={limit} /></div>}
              {!premium && refund && <div className="mt-4"><Notice>Your payment of {formatINR(BigInt(refund.amountPaise))} was refunded in full on {formatInstant(refund.refundedAt!)}, so Premium ended that day. Your invoices are all here. New PDFs carry the watermark. <Link href="/refunds" className="underline">Refund policy</Link></Notice></div>}
              {subscription?.status === "PENDING" && <div className="mt-4"><Notice tone="warning">Your last renewal did not go through. Razorpay will try again. Check the email it sent you to change your payment method.</Notice></div>}
              {subscription?.status === "HALTED" && <div className="mt-4"><Notice tone="error">Renewals stopped after several failed payments. Your invoices are safe. Get Premium again to continue.</Notice></div>}
              {subscription && <p className="mt-4 text-sm">Subscription: <Tag tone={SUBSCRIPTION_LABELS[subscription.status][1]}>{SUBSCRIPTION_LABELS[subscription.status][0]}</Tag></p>}
            </div>
            <ManageSubscription canCancel={renewing} paidUntil={until} />
          </div>
        </Card>

        {upgrade && (
          <Card i={1} className="bg-canary! lg:col-span-7">
            <div className="grid gap-x-10 gap-y-5 text-ink sm:grid-cols-[auto_minmax(0,1fr)]">
              <div><h2 className="title">Premium</h2><p className="num mt-2"><span className="figure figure-lead block">{PREMIUM_PRICE_LABEL}</span> a month</p></div>
              <ul className="grid gap-2.5 sm:border-l-2 sm:border-dashed sm:border-ink sm:pl-10">
                {["Unlimited invoices", "PDFs with no watermark", "Your logo and brand colour", "Letterhead, Band and Ledger templates"].map((point) => <li key={point} className="flex gap-2.5"><Icon name="check" className="mt-0.5 size-5 text-ink" />{point}</li>)}
              </ul>
            </div>
            <div className="mt-6">
              <SubscribeButton available={razorpayConfigured()} />
              <p className="mt-3 text-sm text-ink">Renews every month through Razorpay until you cancel. A full refund ends Premium at once. <Link href="/terms" className="underline">Terms</Link> and <Link href="/refunds" className="underline">refund policy</Link></p>
            </div>
          </Card>
        )}

        <Card title="Payment history" i={2} className="lg:col-span-12">
          {payments.length === 0 ? <p>No payments yet. Each one will be listed here with its Razorpay ID.</p> : (
            <table className="table">
              <thead><tr><th scope="col">Date</th><th scope="col">Status</th><th scope="col" className="max-sm:hidden">Method</th><th scope="col" className="max-md:hidden">Razorpay payment ID</th><th scope="col" className="text-right!">Amount</th></tr></thead>
              <tbody>
                {payments.map((payment) => (
                  <tr key={payment.id}>
                    <td className="num whitespace-nowrap">{formatInstant(payment.paidAt ?? payment.createdAt)}</td>
                    <td><Tag tone={PAYMENT_LABELS[payment.status][1]}>{PAYMENT_LABELS[payment.status][0]}</Tag>{payment.errorDescription && <span className="mt-1 block text-sm text-muted">{payment.errorDescription}</span>}{refundNote(payment) && <span className="num mt-1 block text-sm text-muted">{refundNote(payment)}</span>}</td>
                    <td className="max-sm:hidden">{methodLabel(payment.method)}</td>
                    <td className="num max-md:hidden">{payment.providerPaymentId}</td>
                    <td className="num whitespace-nowrap text-right font-semibold text-ink">{formatINR(BigInt(payment.amountPaise))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </>
  );
}
