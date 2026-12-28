import "server-only";
import { z } from "zod";
import type { Prisma, WebhookStatus } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { sha256 } from "@/lib/crypto";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { syncSubscription } from "@/modules/subscription/service";
import { applyStatus, grantPaidPeriod, lockSubscription, recordPayment } from "@/modules/subscription/sync";
import { isValidWebhookSignature, paymentEntity, razorpay, refundEntity, subscriptionEntity, type RazorpayRefund } from "./razorpay";

const PROVIDER = "razorpay";
/** Razorpay stops retrying after about a day. Anything much older is a replay. */
const MAX_AGE_SECONDS = 7 * 86_400;

const eventSchema = z.object({
  event: z.string().max(80),
  created_at: z.number().int(),
  payload: z.object({
    subscription: z.object({ entity: subscriptionEntity }).optional(),
    payment: z.object({ entity: paymentEntity }).optional(),
    refund: z.object({ entity: refundEntity }).optional(),
  }),
});
type WebhookPayload = z.infer<typeof eventSchema>;

const HANDLED = /^(subscription\.(authenticated|activated|charged|pending|halted|cancelled|completed|paused|resumed|expired)|payment\.(captured|failed)|refund\.(processed|failed))$/;

export type WebhookOutcome = "processed" | "duplicate" | "ignored";

/** Finds which subscription an event belongs to. A payment or refund event is traced through its provider invoice. */
async function subscriptionIdFor(event: WebhookPayload): Promise<string | null> {
  const db = await getDb();
  const direct = event.payload.subscription?.entity.id;
  if (direct) return direct;
  const refundOf = event.payload.refund?.entity.payment_id;
  const payment = event.payload.payment?.entity ?? (refundOf ? await razorpay.getPayment(refundOf) : null);
  if (!payment) return null;
  const known = await db.payment.findUnique({ where: { providerPaymentId: payment.id }, select: { subscription: { select: { providerSubscriptionId: true } } } });
  if (known?.subscription) return known.subscription.providerSubscriptionId;
  return payment.invoice_id ? ((await razorpay.getInvoice(payment.invoice_id)).subscription_id ?? null) : null;
}

/**
 * A refund event only says where to look. What was paid back, and which months are still paid for, is read
 * from Razorpay, so a late, repeated or mistaken event cannot end Premium by itself.
 */
async function applyRefundEvent(type: string, refund: RazorpayRefund, providerSubscriptionId: string): Promise<void> {
  const db = await getDb();
  const local = await db.subscription.findUnique({ where: { providerSubscriptionId } });
  if (!local) return;
  const refunds = await razorpay.listRefunds(refund.payment_id);
  const listed = refunds.find(({ id }) => id === refund.id)?.status;
  if (type === "refund.processed" && listed !== "processed" && listed !== "failed") {
    throw new AppError(503, "REFUND_NOT_CONFIRMED", "Razorpay does not list this refund as processed yet."); // Razorpay sends it again.
  }
  await syncSubscription(local, { paymentId: refund.payment_id, refunds });
}

/**
 * Verifies, stores and applies one webhook. The stored event row is locked while
 * it is applied, and its status commits with the change, so the same event can
 * arrive any number of times, even in parallel, and take effect once.
 */
export async function handleRazorpayWebhook(rawBody: Buffer, signature: string | null, eventId: string | null): Promise<WebhookOutcome> {
  if (!signature || !isValidWebhookSignature(rawBody, signature)) throw new AppError(401, "BAD_SIGNATURE", "Invalid webhook signature.");
  if (!eventId || eventId.length > 120) throw new AppError(400, "MISSING_EVENT_ID", "Missing webhook event id.");

  const event = eventSchema.parse(JSON.parse(rawBody.toString("utf8")));
  if (event.created_at < Date.now() / 1000 - MAX_AGE_SECONDS) throw new AppError(400, "STALE_EVENT", "This webhook is too old.");

  const db = await getDb();
  const payloadHash = sha256(rawBody.toString("utf8"));
  await db.webhookEvent.createMany({
    // The Zod output holds only the fields listed above, so no contact or card details are kept.
    data: [{ provider: PROVIDER, eventId, payloadHash, type: event.event, payload: event as unknown as Prisma.InputJsonValue }],
    skipDuplicates: true,
  });
  const stored = await db.webhookEvent.findFirstOrThrow({ where: { provider: PROVIDER, OR: [{ eventId }, { payloadHash }] }, select: { id: true, status: true } });
  if (stored.status === "PROCESSED" || stored.status === "IGNORED") return "duplicate";

  try {
    const subscriptionId = HANDLED.test(event.event) ? await subscriptionIdFor(event) : null;
    const refund = event.payload.refund?.entity;
    if (subscriptionId && refund) await applyRefundEvent(event.event, refund, subscriptionId);
    return await db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<{ status: WebhookStatus }[]>`
        SELECT "status"::text AS "status" FROM "WebhookEvent" WHERE "id" = ${stored.id} FOR UPDATE`;
      if (row?.status === "PROCESSED" || row?.status === "IGNORED") return "duplicate";

      const finish = async (status: "PROCESSED" | "IGNORED", error: string | null = null) => {
        await tx.webhookEvent.update({ where: { id: stored.id }, data: { status, error, processedAt: new Date() } });
        return status === "PROCESSED" ? "processed" as const : "ignored" as const;
      };
      if (!subscriptionId) return finish("IGNORED", "No subscription to update");
      const local = await lockSubscription(tx, subscriptionId);
      if (!local) return finish("IGNORED", "Unknown subscription");

      const remote = event.payload.subscription?.entity;
      if (remote && remote.plan_id !== local.providerPlanId) return finish("IGNORED", "Plan does not match");
      const updated = remote ? await applyStatus(tx, local, remote, new Date(event.created_at * 1000)) : local;
      const payment = event.payload.payment?.entity;
      if (payment) await recordPayment(tx, updated, payment);
      if (event.event === "refund.failed" && refund) await audit(tx, { action: "payment.refund_failed", targetType: "Payment", targetId: refund.payment_id, metadata: { refundId: refund.id, amountPaise: refund.amount } });
      if (event.event === "subscription.charged" && payment && remote) {
        await grantPaidPeriod(tx, updated, payment, remote.current_start, remote.current_end);
      }
      return finish("PROCESSED");
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message.slice(0, 300) : "unknown error";
    await db.webhookEvent.updateMany({ where: { id: stored.id, status: { in: ["RECEIVED", "FAILED"] } }, data: { status: "FAILED", error: reason } });
    throw error; // A 5xx makes Razorpay deliver it again.
  }
}
