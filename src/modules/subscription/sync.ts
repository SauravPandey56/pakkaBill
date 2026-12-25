import "server-only";
import type { PaymentStatus, Subscription, SubscriptionStatus } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import type { Tx } from "@/lib/db";
import type { RazorpayPayment, RazorpaySubscription } from "@/modules/payment/razorpay";
import { getEntitlements } from "./entitlements";

/** Rules for applying provider state to our records. Shared by checkout, webhooks and manual sync. */

export const TERMINAL: SubscriptionStatus[] = ["CANCELLED", "COMPLETED", "EXPIRED"];
const PROGRESS: Record<SubscriptionStatus, number> = {
  CREATED: 0, AUTHENTICATED: 1, ACTIVE: 2, PENDING: 2, HALTED: 2, PAUSED: 2, CANCELLED: 3, COMPLETED: 3, EXPIRED: 3,
};
const PAYMENT_PROGRESS: Record<PaymentStatus, number> = { CREATED: 0, AUTHORIZED: 1, FAILED: 1, CAPTURED: 2, REFUNDED: 3 };

const fromUnix = (seconds: number | null | undefined) => (seconds ? new Date(seconds * 1000) : null);

/** Locks and returns our row, so concurrent events for one subscription apply in turn. */
export async function lockSubscription(tx: Tx, providerSubscriptionId: string): Promise<Subscription | null> {
  await tx.$queryRaw`SELECT "id" FROM "Subscription" WHERE "providerSubscriptionId" = ${providerSubscriptionId} FOR UPDATE`;
  return tx.subscription.findUnique({ where: { providerSubscriptionId } });
}

/**
 * Updates the status only. Paid time is never taken from a status event: a
 * failed renewal moves the provider's cycle forward without any money arriving.
 *
 * Events can arrive late or out of order. A status never moves back a stage,
 * never leaves a terminal state, and an older event never replaces a newer one.
 * Pass `eventAt` null for a direct API read: it is current by definition, and
 * leaving lastEventAt alone keeps clock skew from hiding the next webhook.
 */
export async function applyStatus(tx: Tx, local: Subscription, remote: RazorpaySubscription, eventAt: Date | null): Promise<Subscription> {
  const status = remote.status.toUpperCase() as SubscriptionStatus;
  if (eventAt && local.lastEventAt && eventAt < local.lastEventAt) return local;
  if (PROGRESS[status] < PROGRESS[local.status] || (TERMINAL.includes(local.status) && status !== local.status)) return local;
  if (status !== local.status) {
    await audit(tx, { action: "subscription.status", targetType: "Subscription", targetId: local.id, metadata: { from: local.status, to: status } });
  }
  return tx.subscription.update({
    where: { id: local.id },
    data: {
      status,
      ...(eventAt && { lastEventAt: eventAt }),
      ...(status === "CANCELLED" && !local.cancelledAt && { cancelledAt: eventAt ?? new Date() }),
    },
  });
}

/**
 * Records a payment. Status only moves forward, so a late "failed" event cannot undo a capture.
 * A payment that calls itself refunded was captured first. Whether the money has gone back is for applyRefunds() to say.
 */
export async function recordPayment(tx: Tx, local: Subscription, remote: RazorpayPayment): Promise<void> {
  const status = (remote.status === "refunded" ? "captured" : remote.status).toUpperCase() as PaymentStatus;
  const existing = await tx.payment.findUnique({ where: { providerPaymentId: remote.id } });
  if (existing && PAYMENT_PROGRESS[status] <= PAYMENT_PROGRESS[existing.status]) return;
  const data = {
    amountPaise: remote.amount,
    currency: remote.currency,
    status,
    method: remote.method ?? null,
    errorCode: remote.error_code ?? null,
    errorDescription: remote.error_description?.slice(0, 300) ?? null,
    ...(status === "CAPTURED" && { paidAt: fromUnix(remote.created_at) ?? new Date() }),
  };
  await tx.payment.upsert({
    where: { providerPaymentId: remote.id },
    create: { ...data, providerPaymentId: remote.id, userId: local.userId, subscriptionId: local.id },
    update: data,
  });
  await audit(tx, { action: `payment.${status.toLowerCase()}`, targetType: "Payment", targetId: remote.id, metadata: { amountPaise: remote.amount, subscriptionId: local.id } });
}

/**
 * Grants paid time. Requires a captured payment of exactly what this subscription was sold for, which
 * stays the same when the price of new ones changes. The end
 * date only ever moves forward, so replays change nothing.
 */
export async function grantPaidPeriod(tx: Tx, local: Subscription, payment: RazorpayPayment, start: number | null | undefined, end: number | null | undefined): Promise<boolean> {
  const periodEnd = fromUnix(end);
  if (payment.status !== "captured" || !periodEnd) return false;
  if (payment.amount !== local.amountPaise || payment.currency !== "INR") {
    await audit(tx, { action: "payment.amount_mismatch", targetType: "Payment", targetId: payment.id, metadata: { amountPaise: payment.amount, currency: payment.currency } });
    return false;
  }
  // Finds nothing once the payment is paid back in full, so a late or repeated event cannot bring Premium back.
  const { count: kept } = await tx.payment.updateMany({ where: { providerPaymentId: payment.id, status: "CAPTURED" }, data: { periodEnd } });
  if (kept === 0) return false;
  const { count } = await tx.subscription.updateMany({
    where: { id: local.id, OR: [{ currentPeriodEnd: null }, { currentPeriodEnd: { lt: periodEnd } }] },
    data: { currentPeriodStart: fromUnix(start), currentPeriodEnd: periodEnd },
  });
  if (count > 0) {
    await audit(tx, { action: "subscription.period_paid", targetType: "Subscription", targetId: local.id, metadata: { paymentId: payment.id, paidUntil: periodEnd.toISOString() } });
  }
  return true;
}

/** A payment as read from Razorpay, with the total of its processed refunds. */
export interface CheckedPayment { payment: RazorpayPayment; refundedPaise: number }
export interface RefundNotice { paymentId: string; amountPaise: number; refundedPaise: number }

/**
 * Applies money Razorpay has paid back and returns what is new, for the customer's email. Nothing is new the
 * second time, so events may repeat or arrive late. A full refund ends Premium at once, unless another month
 * that is still paid for covers today. Run it after every payment is recorded, or that other month is not seen.
 */
export async function applyRefunds(tx: Tx, local: Subscription, payments: CheckedPayment[]): Promise<{ notices: RefundNotice[]; premiumEnded: boolean }> {
  const notices: RefundNotice[] = [];
  for (const { payment: { id: paymentId }, refundedPaise } of payments.filter((checked) => checked.refundedPaise > 0)) {
    const { count } = await tx.payment.updateMany({ where: { providerPaymentId: paymentId, refundedPaise: { lt: refundedPaise } }, data: { refundedPaise, refundedAt: new Date() } });
    if (count === 0) continue;
    const { amountPaise } = await tx.payment.findUniqueOrThrow({ where: { providerPaymentId: paymentId } });
    const full = refundedPaise === amountPaise;
    if (full) await tx.payment.update({ where: { providerPaymentId: paymentId }, data: { status: "REFUNDED" } });
    await audit(tx, { action: full ? "payment.refunded" : "payment.partly_refunded", targetType: "Payment", targetId: paymentId, metadata: { refundedPaise, amountPaise, subscriptionId: local.id } });
    notices.push({ paymentId, amountPaise, refundedPaise });
  }
  if (!notices.some((notice) => notice.refundedPaise === notice.amountPaise)) return { notices, premiumEnded: false };

  const now = new Date();
  const stillPaid = await tx.payment.count({ where: { subscriptionId: local.id, status: "CAPTURED", periodEnd: { gt: now } } });
  if (stillPaid > 0) return { notices, premiumEnded: false };
  const before = await getEntitlements(tx, local.userId, now);
  const { status, currentPeriodEnd, cancelledAt } = await tx.subscription.findUniqueOrThrow({ where: { id: local.id } });
  await tx.subscription.update({
    where: { id: local.id },
    data: {
      status: TERMINAL.includes(status) ? status : "CANCELLED",
      cancelledAt: cancelledAt ?? now,
      ...(currentPeriodEnd && currentPeriodEnd > now && { currentPeriodEnd: now }),
    },
  });
  await audit(tx, { action: "subscription.ended_by_refund", targetType: "Subscription", targetId: local.id, metadata: { from: status, paidUntil: currentPeriodEnd?.toISOString() ?? null } });
  return { notices, premiumEnded: before.plan === "PREMIUM" && (await getEntitlements(tx, local.userId, now)).plan === "FREE" };
}
