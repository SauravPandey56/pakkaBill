import "server-only";
import { PREMIUM_PRICE_PAISE } from "@/config/plans";
import type { Prisma, Subscription, SubscriptionStatus } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { getDb, uniqueViolation } from "@/lib/db";
import { env } from "@/lib/env";
import { AppError, notFound } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { refundMail, sendMail } from "@/modules/mail/send";
import { isValidCheckoutSignature, razorpay, type RazorpayRefund } from "@/modules/payment/razorpay";
import { getEntitlements } from "./entitlements";
import { applyRefunds, applyStatus, grantPaidPeriod, lockSubscription, recordPayment, TERMINAL, type CheckedPayment, type RefundNotice } from "./sync";

export const LIVE_STATUSES: SubscriptionStatus[] = ["CREATED", "AUTHENTICATED", "ACTIVE", "PENDING", "HALTED", "PAUSED"];

async function liveSubscription(userId: string) {
  const db = await getDb();
  return db.subscription.findFirst({ where: { userId, status: { in: LIVE_STATUSES } } });
}
const checkout = (subscriptionId: string) => ({ subscriptionId, keyId: env().RAZORPAY_KEY_ID! });

/**
 * Reads a payment and what has been paid back of it. Only processed refunds count: Razorpay's docs do not say
 * when the payment's own status changes, or whether it changes back if a refund fails.
 */
async function checkPayment(paymentId: string, known?: RazorpayRefund[]): Promise<CheckedPayment> {
  const payment = await razorpay.getPayment(paymentId);
  const refunds = known ?? (payment.amount_refunded || payment.status === "refunded" ? await razorpay.listRefunds(paymentId) : []);
  const total = refunds.filter((refund) => refund.status === "processed").reduce((sum, refund) => sum + refund.amount, 0);
  return { payment, refundedPaise: Math.min(total, payment.amount) };
}
const isPaidBack = ({ payment, refundedPaise }: CheckedPayment) => refundedPaise > 0 && refundedPaise === payment.amount;
const hasEnded = (remoteStatus: string) => TERMINAL.includes(remoteStatus.toUpperCase() as SubscriptionStatus);

/**
 * Pulls status, every paid invoice and every refund from Razorpay. Repairs anything a missed webhook left behind.
 * `refunded` is the payment a refund event is about, with its refunds as just read.
 */
export async function syncSubscription(local: Subscription, refunded?: { paymentId: string; refunds: RazorpayRefund[] }): Promise<Subscription> {
  const db = await getDb();
  const [remote, { items }] = await Promise.all([razorpay.getSubscription(local.providerSubscriptionId), razorpay.listInvoices(local.providerSubscriptionId)]);
  const invoices = new Map(items.filter((invoice) => invoice.status === "paid" && invoice.payment_id).map((invoice) => [invoice.payment_id!, invoice]));
  const payments = await Promise.all([...new Set([...invoices.keys(), ...(refunded ? [refunded.paymentId] : [])])]
    .map((paymentId) => checkPayment(paymentId, paymentId === refunded?.paymentId ? refunded.refunds : undefined)));
  const { updated, mails } = await db.$transaction(async (tx) => {
    const locked = await lockSubscription(tx, local.providerSubscriptionId);
    if (!locked) throw notFound("That subscription");
    const current = await applyStatus(tx, locked, remote, null);
    for (const checked of payments) {
      const invoice = invoices.get(checked.payment.id);
      await recordPayment(tx, current, checked.payment);
      if (!isPaidBack(checked)) await grantPaidPeriod(tx, current, checked.payment, invoice?.billing_start, invoice?.billing_end);
    }
    const mails = await refundMails(tx, current.userId, await applyRefunds(tx, current, payments));
    return { mails, updated: await tx.subscription.findUniqueOrThrow({ where: { id: current.id } }) };
  });
  for (const { paymentId, mail } of mails) {
    // In the background: Razorpay waits five seconds for an answer. Billing shows the same news, so a failed email is only written down.
    void sendMail(mail).catch(() => audit(db, { action: "payment.refund_email_failed", targetType: "Payment", targetId: paymentId })).catch(() => {});
  }
  // Our record says it is over, and the customer had not switched renewals off: Razorpay still has to hear it.
  if (payments.some(isPaidBack) && updated.status === "CANCELLED" && !updated.cancelAtPeriodEnd && !hasEnded(remote.status)) await stopRenewal(updated);
  return updated;
}

/** Razorpay does not end a subscription when it refunds a payment. Without this the customer would be charged again. */
async function stopRenewal(subscription: Subscription): Promise<void> {
  try {
    await razorpay.cancelSubscription(subscription.providerSubscriptionId, false);
  } catch (error) {
    // After an outage the caller fails and Razorpay sends the event again. A refusal would be the same every time:
    // either it has already ended, or an admin has to look.
    if (!(error instanceof AppError && error.code === "PAYMENT_PROVIDER_REFUSED")) throw error;
    const { status } = await razorpay.getSubscription(subscription.providerSubscriptionId);
    if (!hasEnded(status)) {
      const db = await getDb();
      await audit(db, { action: "subscription.cancel_failed", targetType: "Subscription", targetId: subscription.id });
    }
  }
}

async function refundMails(tx: Prisma.TransactionClient, userId: string, { notices, premiumEnded }: { notices: RefundNotice[]; premiumEnded: boolean }) {
  if (notices.length === 0) return [];
  const { email } = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { email: true } });
  const { paidUntil } = await getEntitlements(tx, userId);
  return notices.map((notice) => ({ paymentId: notice.paymentId, mail: refundMail(email, { ...notice, premiumEnded, paidUntil }) }));
}

/**
 * Returns a subscription ready for checkout. A retry reuses the open one
 * instead of creating a second, so a user can never be billed twice.
 */
export async function beginSubscription(userId: string): Promise<{ subscriptionId: string; keyId: string }> {
  await rateLimit(`subscribe:${userId}`, 10, 3600);
  const db = await getDb();
  const live = await liveSubscription(userId);
  if (live) {
    const current = await syncSubscription(live);
    if (current.status === "CREATED") return checkout(current.providerSubscriptionId);
    if (current.status === "HALTED") {
      // Renewals gave up. Close it so a fresh subscription can start.
      const closed = await razorpay.cancelSubscription(current.providerSubscriptionId, false);
      await db.$transaction(async (tx) => {
        const locked = await lockSubscription(tx, current.providerSubscriptionId);
        if (locked) await applyStatus(tx, locked, closed, null);
      });
    } else if (LIVE_STATUSES.includes(current.status)) {
      const message = current.cancelAtPeriodEnd
        ? "Your Premium plan is set to end with the current period. You can subscribe again once it ends."
        : current.status === "PENDING"
          ? "Your last renewal is being retried. Update your payment method from the link Razorpay emailed you."
          : "You already have a Premium subscription.";
      throw new AppError(409, "ALREADY_SUBSCRIBED", message);
    }
  }

  await razorpay.assertPlanMatchesPrice();
  const remote = await razorpay.createSubscription(userId);
  try {
    await db.$transaction(async (tx) => {
      const row = await tx.subscription.create({
        data: { userId, providerSubscriptionId: remote.id, providerPlanId: remote.plan_id, amountPaise: PREMIUM_PRICE_PAISE },
      });
      await audit(tx, { actorId: userId, action: "subscription.created", targetType: "Subscription", targetId: row.id });
    });
    return checkout(remote.id);
  } catch (error) {
    if (!uniqueViolation(error)) throw error;
    // A second tab won the race. Drop this one and use the first.
    await razorpay.cancelSubscription(remote.id, false).catch(() => {});
    const winner = await liveSubscription(userId);
    if (!winner) throw error;
    return checkout(winner.providerSubscriptionId);
  }
}

/**
 * Handles the browser's return from checkout. The signature proves Razorpay
 * issued it; the payment and subscription are then read back from Razorpay, and
 * only a captured payment for the right amount turns Premium on.
 */
export async function confirmCheckout(userId: string, input: { paymentId: string; signature: string }): Promise<{ active: boolean }> {
  await rateLimit(`confirm:${userId}`, 20, 3600);
  const db = await getDb();
  // The subscription id comes from our own record, not from the browser.
  const local = await liveSubscription(userId);
  if (!local) throw notFound("That subscription");
  if (!isValidCheckoutSignature(input.paymentId, local.providerSubscriptionId, input.signature)) {
    await audit(db, { actorId: userId, action: "payment.bad_signature", targetType: "Subscription", targetId: local.id });
    throw new AppError(400, "BAD_SIGNATURE", "We could not verify this payment. If money was taken, contact support with your payment ID.");
  }
  const [checked, remote] = await Promise.all([
    checkPayment(input.paymentId), razorpay.getSubscription(local.providerSubscriptionId),
  ]);
  const { payment } = checked;
  // The period comes from the invoice this payment settled, never from the subscription: its
  // current cycle moves on when a renewal fails, and an old payment must not buy the new one.
  const invoice = payment.invoice_id ? await razorpay.getInvoice(payment.invoice_id) : null;
  const paidFor = invoice?.subscription_id === local.providerSubscriptionId && invoice.payment_id === payment.id ? invoice : null;
  await db.$transaction(async (tx) => {
    const locked = await lockSubscription(tx, local.providerSubscriptionId);
    if (!locked) throw notFound("That subscription");
    const updated = await applyStatus(tx, locked, remote, null);
    await recordPayment(tx, updated, payment);
    if (!isPaidBack(checked)) await grantPaidPeriod(tx, updated, payment, paidFor?.billing_start, paidFor?.billing_end);
  });
  return { active: (await getEntitlements(db, userId)).plan === "PREMIUM" };
}

/** Stops renewal. Premium stays on until the paid period ends. */
export async function cancelSubscription(userId: string): Promise<{ paidUntil: Date | null }> {
  await rateLimit(`cancel:${userId}`, 10, 3600);
  const db = await getDb();
  const live = await liveSubscription(userId);
  if (!live) throw notFound("An active subscription");
  if (live.cancelAtPeriodEnd) return { paidUntil: live.currentPeriodEnd };
  const atCycleEnd = live.status === "ACTIVE";
  const remote = await razorpay.cancelSubscription(live.providerSubscriptionId, atCycleEnd);
  const updated = await db.$transaction(async (tx) => {
    const locked = await lockSubscription(tx, live.providerSubscriptionId);
    if (!locked) throw notFound("That subscription");
    await audit(tx, { actorId: userId, action: "subscription.cancel_requested", targetType: "Subscription", targetId: locked.id });
    const marked = await tx.subscription.update({ where: { id: locked.id }, data: { cancelAtPeriodEnd: true, cancelledAt: new Date() } });
    return applyStatus(tx, marked, remote, null);
  });
  return { paidUntil: updated.currentPeriodEnd };
}

export async function syncForUser(userId: string): Promise<{ active: boolean }> {
  await rateLimit(`sync:${userId}`, 20, 3600);
  const db = await getDb();
  const latest = await db.subscription.findFirst({ where: { userId }, orderBy: { createdAt: "desc" } });
  if (latest) await syncSubscription(latest);
  return { active: (await getEntitlements(db, userId)).plan === "PREMIUM" };
}

/** The full refund that ended this person's latest subscription, for a month after it happened. */
export async function refundThatEndedPremium(userId: string) {
  const db = await getDb();
  const latest = await db.subscription.findFirst({
    where: { userId, status: { not: "CREATED" } }, orderBy: { createdAt: "desc" },
    select: { payments: { where: { status: "REFUNDED", refundedAt: { gt: new Date(Date.now() - 30 * 86_400_000) }, periodEnd: { gt: db.payment.fields.refundedAt } }, orderBy: { refundedAt: "desc" }, take: 1 } },
  });
  return latest?.payments[0] ?? null;
}

export async function getBilling(userId: string) {
  const db = await getDb();
  const [entitlements, subscription, payments] = await Promise.all([
    getEntitlements(db, userId),
    db.subscription.findFirst({ where: { userId, status: { not: "CREATED" } }, orderBy: { createdAt: "desc" } }),
    db.payment.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 50 }),
  ]);
  return { entitlements, subscription, payments };
}
