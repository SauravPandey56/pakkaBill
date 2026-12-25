import "server-only";
import { z } from "zod";
import { PREMIUM_PRICE_PAISE } from "@/config/plans";
import { hmacSha256, safeEqual } from "@/lib/crypto";
import { env, razorpayConfigured } from "@/lib/env";
import { AppError } from "@/lib/errors";

/** Thin client for the Razorpay REST endpoints this app uses. Responses are validated, not assumed. */

const unixTime = z.number().int().nullish();

export const subscriptionEntity = z.object({
  id: z.string(),
  plan_id: z.string(),
  status: z.enum(["created", "authenticated", "active", "pending", "halted", "cancelled", "completed", "expired", "paused"]),
  current_start: unixTime,
  current_end: unixTime,
  short_url: z.string().nullish(),
});
export const paymentEntity = z.object({
  id: z.string(),
  amount: z.number().int().nonnegative(),
  currency: z.string(),
  status: z.enum(["created", "authorized", "captured", "refunded", "failed"]),
  amount_refunded: z.number().int().nullish(),
  method: z.string().nullish(),
  invoice_id: z.string().nullish(),
  error_code: z.string().nullish(),
  error_description: z.string().nullish(),
  created_at: unixTime,
});
/** Razorpay's statuses are pending, processed and failed. Only a processed refund has paid money back. */
export const refundEntity = z.object({ id: z.string(), payment_id: z.string(), amount: z.number().int().nonnegative(), status: z.string().nullish() });
const invoiceEntity = z.object({
  id: z.string(),
  subscription_id: z.string().nullish(),
  payment_id: z.string().nullish(),
  status: z.string().nullish(),
  billing_start: unixTime,
  billing_end: unixTime,
});
const planEntity = z.object({
  id: z.string(), period: z.string(), interval: z.number(), item: z.object({ amount: z.number(), currency: z.string() }),
});

export type RazorpaySubscription = z.infer<typeof subscriptionEntity>;
export type RazorpayPayment = z.infer<typeof paymentEntity>;
export type RazorpayRefund = z.infer<typeof refundEntity>;

async function call<T>(schema: z.ZodType<T>, method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  if (!razorpayConfigured()) throw new AppError(503, "PAYMENTS_NOT_CONFIGURED", "Payments are not set up yet.");
  const { RAZORPAY_API_BASE, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET } = env();
  let response: Response;
  try {
    response = await fetch(`${RAZORPAY_API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${RAZORPAY_KEY_ID}:${RAZORPAY_KEY_SECRET}`).toString("base64")}`,
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
  } catch {
    throw new AppError(502, "PAYMENT_PROVIDER_UNAVAILABLE", "The payment provider did not respond. You have not been charged by this request. Try again.");
  }
  if (!response.ok) {
    console.error(`Razorpay ${method} ${path.split("?")[0]} failed with ${response.status}`);
    throw new AppError(502, response.status === 400 ? "PAYMENT_PROVIDER_REFUSED" : "PAYMENT_PROVIDER_ERROR", "The payment provider rejected this request. Try again in a few minutes.");
  }
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) {
    console.error(`Razorpay ${method} ${path.split("?")[0]} answered in an unexpected form`);
    throw new AppError(502, "PAYMENT_PROVIDER_ERROR", "The payment provider sent an answer we could not read. Try again in a few minutes.");
  }
  return parsed.data;
}

const id = encodeURIComponent;

export const razorpay = {
  createSubscription: (userId: string) =>
    call(subscriptionEntity, "POST", "/subscriptions", {
      plan_id: env().RAZORPAY_PLAN_ID,
      total_count: 120,
      quantity: 1,
      customer_notify: 1,
      // An unpaid subscription lapses after a day instead of staying open.
      expire_by: Math.floor(Date.now() / 1000) + 86_400,
      notes: { userId },
    }),
  getSubscription: (subscriptionId: string) => call(subscriptionEntity, "GET", `/subscriptions/${id(subscriptionId)}`),
  cancelSubscription: (subscriptionId: string, atCycleEnd: boolean) =>
    call(subscriptionEntity, "POST", `/subscriptions/${id(subscriptionId)}/cancel`, { cancel_at_cycle_end: atCycleEnd ? 1 : 0 }),
  getPayment: (paymentId: string) => call(paymentEntity, "GET", `/payments/${id(paymentId)}`),
  listRefunds: async (paymentId: string) => (await call(z.object({ items: z.array(refundEntity) }), "GET", `/payments/${id(paymentId)}/refunds?count=100`)).items,
  getInvoice: (invoiceId: string) => call(invoiceEntity, "GET", `/invoices/${id(invoiceId)}`),
  listInvoices: (subscriptionId: string) =>
    call(z.object({ items: z.array(invoiceEntity) }), "GET", `/invoices?subscription_id=${id(subscriptionId)}&count=100`),
  /** Refuses to sell if the dashboard plan does not match the advertised price. */
  async assertPlanMatchesPrice(): Promise<void> {
    const plan = await call(planEntity, "GET", `/plans/${id(env().RAZORPAY_PLAN_ID!)}`);
    if (plan.item.amount !== PREMIUM_PRICE_PAISE || plan.item.currency !== "INR" || plan.period !== "monthly" || plan.interval !== 1) {
      console.error("RAZORPAY_PLAN_ID does not match the configured monthly price");
      throw new AppError(503, "PLAN_MISMATCH", "Checkout is unavailable while we fix a pricing problem.");
    }
  },
};

/** Subscription checkout signs "payment_id|subscription_id" with the key secret. */
export function isValidCheckoutSignature(paymentId: string, subscriptionId: string, signature: string): boolean {
  const secret = env().RAZORPAY_KEY_SECRET;
  return Boolean(secret) && safeEqual(hmacSha256(secret!, `${paymentId}|${subscriptionId}`), signature);
}

/** Webhooks sign the exact bytes of the body with a separate secret. */
export function isValidWebhookSignature(rawBody: Buffer, signature: string): boolean {
  const secret = env().RAZORPAY_WEBHOOK_SECRET;
  return Boolean(secret) && safeEqual(hmacSha256(secret!, rawBody), signature);
}
