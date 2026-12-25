import { createHmac, randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

const token = (prefix: string) => `${prefix}_${randomBytes(7).toString("hex")}`;
const nowSeconds = () => Math.floor(Date.now() / 1000);
const REFUSED = { error: { code: "BAD_REQUEST_ERROR", description: "Subscription is not cancellable in cancelled status." } };

/**
 * A local stand-in for the Razorpay endpoints the app calls. It lets tests
 * exercise the real HTTP client. It is not evidence about the live service.
 */
export class FakeRazorpay {
  plan = { id: "plan_premium", period: "monthly", interval: 1, item: { amount: 24900, currency: "INR" } };
  subscriptions = new Map<string, Record<string, unknown> & { id: string; status: string }>();
  payments = new Map<string, Record<string, unknown> & { id: string }>();
  invoices = new Map<string, Record<string, unknown> & { id: string }>();
  refunds: { id: string; payment_id: string; amount: number; currency: string; status: string }[] = [];
  requests: string[] = [];
  failNext = 0;
  private server?: Server;

  constructor(readonly keySecret = "rzp_test_secret", readonly webhookSecret = "webhook_test_secret") {}

  async start(port = 0): Promise<string> {
    this.server = createServer(async (request, response) => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk as Buffer);
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
      const url = new URL(request.url!, "http://localhost");
      this.requests.push(`${request.method} ${url.pathname}`);
      const result = this.failNext > 0 ? (this.failNext--, undefined) : this.handle(request.method!, url, body);
      response.writeHead(result === REFUSED ? 400 : result ? 200 : 500, { "Content-Type": "application/json" });
      response.end(JSON.stringify(result ?? { error: { description: "failed" } }));
    });
    await new Promise<void>((resolve) => this.server!.listen(port, "127.0.0.1", resolve));
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/v1`;
  }

  async stop() {
    await new Promise((resolve) => this.server?.close(resolve) ?? resolve(undefined));
  }

  private handle(method: string, url: URL, body: Record<string, unknown>): unknown {
    const [, , resource, id, action] = url.pathname.split("/");
    if (resource === "plans") return this.plan;
    if (resource === "subscriptions" && method === "POST" && !id) {
      const created = { id: token("sub"), plan_id: String(body.plan_id), status: "created", current_start: null, current_end: null, notes: body.notes };
      this.subscriptions.set(created.id, created);
      return created;
    }
    const subscription = id ? this.subscriptions.get(id) : undefined;
    if (resource === "subscriptions" && action === "cancel" && subscription) {
      // "Cancel can only be called once per subscription."
      if (subscription.cancelled) return REFUSED;
      subscription.cancelled = true;
      if (!body.cancel_at_cycle_end) subscription.status = "cancelled";
      return subscription;
    }
    if (resource === "subscriptions") return subscription;
    if (resource === "payments" && action === "refunds") return { entity: "collection", items: this.refunds.filter((refund) => refund.payment_id === id) };
    if (resource === "payments") return this.payments.get(id!);
    if (resource === "invoices" && id) return this.invoices.get(id);
    if (resource === "invoices") return { items: [...this.invoices.values()].filter((i) => i.subscription_id === url.searchParams.get("subscription_id")) };
    return undefined;
  }

  /** Simulates a cycle being charged. */
  charge(subscriptionId: string, options: { amount?: number; status?: string; end?: number } = {}) {
    const subscription = this.subscriptions.get(subscriptionId)!;
    const { amount = 24900, status = "captured", end = nowSeconds() + 30 * 86_400 } = options;
    const invoice = { id: token("inv"), subscription_id: subscriptionId, payment_id: "", status: status === "captured" ? "paid" : "issued", billing_start: nowSeconds(), billing_end: end };
    const payment = {
      id: token("pay"), amount, currency: "INR", status, method: "upi", invoice_id: invoice.id, created_at: nowSeconds(),
      email: "payer@example.test", contact: "+919999999999", error_code: status === "failed" ? "BAD_REQUEST_ERROR" : null,
      error_description: status === "failed" ? "Payment was declined by the bank" : null,
    };
    invoice.payment_id = payment.id;
    this.invoices.set(invoice.id, invoice);
    this.payments.set(payment.id, payment);
    if (status === "captured") Object.assign(subscription, { status: "active", current_start: nowSeconds(), current_end: end });
    return { payment, invoice, subscription, signature: this.checkoutSignature(payment.id, subscriptionId) };
  }

  /**
   * Pays money back. The payment calls itself refunded as soon as a refund is asked for, even one that
   * is pending or fails. Razorpay's docs do not say when it does, so the app must not rely on it.
   */
  refund(paymentId: string, { amount, status = "processed" }: { amount?: number; status?: string } = {}) {
    const payment = this.payments.get(paymentId)!;
    const refund = { id: token("rfnd"), payment_id: paymentId, amount: amount ?? Number(payment.amount), currency: "INR", status };
    this.refunds.push(refund);
    const asked = this.refunds.filter((other) => other.payment_id === paymentId).reduce((sum, other) => sum + other.amount, 0);
    const full = asked >= Number(payment.amount);
    Object.assign(payment, { amount_refunded: asked, refund_status: full ? "full" : "partial", ...(full && { status: "refunded" }) });
    return { refund, payment };
  }

  checkoutSignature(paymentId: string, subscriptionId: string) {
    return createHmac("sha256", this.keySecret).update(`${paymentId}|${subscriptionId}`).digest("hex");
  }

  /** A signed webhook, ready to post. */
  webhook(event: string, entities: { subscription?: unknown; payment?: unknown; refund?: unknown }, options: { at?: number; eventId?: string } = {}) {
    const raw = JSON.stringify({
      entity: "event", event, created_at: options.at ?? nowSeconds(),
      payload: Object.fromEntries(Object.entries(entities).filter(([, v]) => v).map(([k, entity]) => [k, { entity }])),
    });
    return {
      raw,
      headers: {
        "content-type": "application/json",
        "x-razorpay-event-id": options.eventId ?? token("evt"),
        "x-razorpay-signature": createHmac("sha256", this.webhookSecret).update(raw).digest("hex"),
      },
    };
  }
}
