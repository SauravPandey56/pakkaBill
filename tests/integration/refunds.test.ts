import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb } from "@/lib/db";
let db: Awaited<ReturnType<typeof getDb>>;
beforeAll(async () => { db = await getDb(); });
import { resetEnvCache } from "@/lib/env";
import { getAdminStats } from "@/modules/admin/service";
import { createInvoice, getInvoice, listInvoices, updateInvoice } from "@/modules/invoice/service";
import { handleRazorpayWebhook } from "@/modules/payment/webhook";
import { invoicePdf } from "@/modules/pdf/service";
import { getEntitlements } from "@/modules/subscription/entitlements";
import { beginSubscription, cancelSubscription, confirmCheckout, syncForUser } from "@/modules/subscription/service";
import { FakeRazorpay } from "../setup/fake-razorpay";
import { invoiceInput, makeUser } from "../setup/fixtures";
import { mailer, outbox } from "../setup/mail";
import { readPdf } from "../setup/pdf";

let fake: FakeRazorpay;
beforeAll(async () => {
  fake = new FakeRazorpay();
  process.env.RAZORPAY_API_BASE = await fake.start();
  resetEnvCache();
});
afterAll(() => fake.stop());
beforeEach(() => {
  fake.failNext = 0;
  fake.requests = [];
});

const WATERMARK = "Made with PakkaBill Free";
const DAY = 86_400;
const now = () => Math.floor(Date.now() / 1000);
const plan = async (userId: string) => (await getEntitlements(db, userId)).plan;
const row = (providerSubscriptionId: string) => db.subscription.findUniqueOrThrow({ where: { providerSubscriptionId } });
const paymentRow = (providerPaymentId: string) => db.payment.findUniqueOrThrow({ where: { providerPaymentId } });
const audited = (action: string) => db.auditLog.count({ where: { action } });
const cancels = () => fake.requests.filter((request) => request.endsWith("/cancel")).length;
const deliver = ({ raw, headers }: ReturnType<FakeRazorpay["webhook"]>) =>
  handleRazorpayWebhook(Buffer.from(raw), headers["x-razorpay-signature"], headers["x-razorpay-event-id"]);
const make = (userId: string, n: number, extra: Record<string, unknown> = {}) => createInvoice(userId, invoiceInput({ number: `INV-000${n}`, ...extra }), crypto.randomUUID());
const watermarked = async (userId: string, id: string) => (await readPdf(new Uint8Array((await invoicePdf(userId, id, false)).bytes))).text.includes(WATERMARK);

/** Someone on Premium whose first month has been charged. */
async function premium() {
  const user = await makeUser();
  const { subscriptionId } = await beginSubscription(user.id);
  const charged = fake.charge(subscriptionId);
  await deliver(fake.webhook("subscription.charged", charged, { at: now() - 60 }));
  expect(await plan(user.id)).toBe("PREMIUM");
  return { user, subscriptionId, charged, paymentId: charged.payment.id };
}
const refunded = (paymentId: string, options: { amount?: number; status?: string } = {}, at?: number) => fake.webhook("refund.processed", fake.refund(paymentId, options), { at });

describe("a full refund", () => {
  it("ends Premium at once, stops the renewal and tells the customer", async () => {
    const { user, subscriptionId, paymentId } = await premium();
    const paidUntil = (await row(subscriptionId)).currentPeriodEnd!;
    expect(await deliver(refunded(paymentId))).toBe("processed");

    expect(await getEntitlements(db, user.id)).toMatchObject({ plan: "FREE", watermark: true, branding: false, premiumTemplates: false, monthlyInvoiceLimit: 5 });
    const ended = await row(subscriptionId);
    expect(ended.status).toBe("CANCELLED");
    expect(ended.currentPeriodEnd!.getTime()).toBeLessThanOrEqual(Date.now());
    expect(await paymentRow(paymentId)).toMatchObject({ status: "REFUNDED", amountPaise: 24900, refundedPaise: 24900, refundedAt: expect.any(Date), periodEnd: paidUntil });
    expect(fake.subscriptions.get(subscriptionId)!.status).toBe("cancelled");
    expect([await audited("payment.refunded"), await audited("subscription.ended_by_refund")]).toEqual([1, 1]);
    expect(await getAdminStats()).toMatchObject({ premium: 0, renewing: 0, capturedPaise: 0n });

    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ to: user.email, subject: expect.stringContaining("Premium has ended") });
    expect(outbox[0]!.text).toContain("₹249.00");
    expect(outbox[0]!.text).toContain("will not renew");
    expect(outbox[0]!.text).toContain(paymentId);
  });

  it("keeps every invoice, and applies Free only to what comes next", async () => {
    const { user, paymentId } = await premium();
    const { id } = await make(user.id, 1, { templateKey: "ledger", notes: "Fragile" });
    for (const n of [2, 3]) await make(user.id, n);
    const before = await invoicePdf(user.id, id, false);
    const downloaded = Buffer.from(before.bytes);
    const stored = await db.invoice.findMany({ include: { items: true }, orderBy: { id: "asc" } });
    expect((await readPdf(new Uint8Array(before.bytes))).text).not.toContain(WATERMARK);

    await deliver(refunded(paymentId));
    expect(await db.invoice.findMany({ include: { items: true }, orderBy: { id: "asc" } })).toEqual(stored);
    expect((await listInvoices(user.id)).total).toBe(3);
    // The file already handed over is as it was. The next one is made on Free.
    expect(before.bytes.equals(downloaded)).toBe(true);
    expect(await watermarked(user.id, id)).toBe(true);
    expect((await getInvoice(user.id, id)).input).toMatchObject({ templateKey: "ledger", notes: "Fragile" });
    await updateInvoice(user.id, id, invoiceInput({ number: "INV-0001", templateKey: "ledger", notes: "Changed" }));

    for (const n of [4, 5]) await make(user.id, n);
    await expect(make(user.id, 6)).rejects.toMatchObject({ code: "QUOTA_EXCEEDED" });
    await expect(make(user.id, 7, { templateKey: "ledger" })).rejects.toMatchObject({ status: 403 });
    expect(await db.invoice.count()).toBe(5);
  });

  it("counts parts that add up to the whole price", async () => {
    const { user, paymentId } = await premium();
    await deliver(refunded(paymentId, { amount: 10_000 }));
    expect(await plan(user.id)).toBe("PREMIUM");
    await deliver(refunded(paymentId, { amount: 14_900 }));
    expect(await plan(user.id)).toBe("FREE");
    expect(await paymentRow(paymentId)).toMatchObject({ status: "REFUNDED", refundedPaise: 24900 });
    expect(outbox).toHaveLength(2);
  });

  it("does not call Razorpay again when the customer had already cancelled", async () => {
    const { user, paymentId, subscriptionId } = await premium();
    await cancelSubscription(user.id);
    fake.requests = [];
    expect(await deliver(refunded(paymentId))).toBe("processed");
    expect([await plan(user.id), cancels(), (await row(subscriptionId)).status]).toEqual(["FREE", 0, "CANCELLED"]);
  });

  it("lets the customer buy Premium again", async () => {
    const { user, subscriptionId, paymentId } = await premium();
    await deliver(refunded(paymentId));
    const again = await beginSubscription(user.id);
    expect(again.subscriptionId).not.toBe(subscriptionId);
    const { payment, signature } = fake.charge(again.subscriptionId);
    expect(await confirmCheckout(user.id, { paymentId: payment.id, signature })).toEqual({ active: true });
    // The refund of the old subscription, delivered once more, does not touch the new one.
    await deliver(fake.webhook("refund.processed", { refund: fake.refunds.find((refund) => refund.payment_id === paymentId), payment: fake.payments.get(paymentId) }));
    expect(await plan(user.id)).toBe("PREMIUM");
  });
});

describe("a refund that is not a confirmed full one", () => {
  it("keeps Premium after a partial refund, and says so", async () => {
    const { user, subscriptionId, paymentId } = await premium();
    const before = await row(subscriptionId);
    expect(await deliver(refunded(paymentId, { amount: 10_000 }))).toBe("processed");
    expect(await plan(user.id)).toBe("PREMIUM");
    expect(await row(subscriptionId)).toMatchObject({ status: "ACTIVE", currentPeriodEnd: before.currentPeriodEnd, cancelAtPeriodEnd: false });
    expect(await paymentRow(paymentId)).toMatchObject({ status: "CAPTURED", refundedPaise: 10_000 });
    expect(cancels()).toBe(0);
    expect((await getAdminStats()).capturedPaise).toBe(14_900n);
    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.subject).toContain("Part of your PakkaBill payment");
    expect(outbox[0]!.text).toContain("₹100.00 of your ₹249.00");
    expect(outbox[0]!.text).toContain("Premium stays on");
  });

  it("does nothing for a failed refund except write it down", async () => {
    const { user, paymentId } = await premium();
    const event = fake.webhook("refund.failed", fake.refund(paymentId, { status: "failed" }));
    expect(await deliver(event)).toBe("processed");
    expect(await deliver(event)).toBe("duplicate");
    expect(await plan(user.id)).toBe("PREMIUM");
    expect(await syncForUser(user.id)).toEqual({ active: true });
    expect(await paymentRow(paymentId)).toMatchObject({ status: "CAPTURED", refundedPaise: 0 });
    expect([await audited("payment.refund_failed"), outbox.length, cancels()]).toEqual([1, 0, 0]);
  });

  it("waits while a refund is pending, whatever the payment calls itself", async () => {
    const { user, paymentId } = await premium();
    const pending = fake.refund(paymentId, { status: "pending" });
    expect(pending.payment.status).toBe("refunded");
    expect(await deliver(fake.webhook("refund.created", pending))).toBe("ignored");
    await deliver(fake.webhook("payment.captured", { payment: pending.payment }));
    expect(await syncForUser(user.id)).toEqual({ active: true });
    expect((await paymentRow(paymentId)).status).toBe("CAPTURED");
    pending.refund.status = "processed";
    await deliver(fake.webhook("refund.processed", pending));
    expect(await plan(user.id)).toBe("FREE");
  });

  it("does not believe the event alone: Razorpay has to list the refund as processed", async () => {
    const { user, paymentId } = await premium();
    const pending = fake.refund(paymentId, { status: "pending" });
    const event = fake.webhook("refund.processed", { ...pending, refund: { ...pending.refund, status: "processed" } });
    await expect(deliver(event)).rejects.toMatchObject({ code: "REFUND_NOT_CONFIRMED" });
    expect(await plan(user.id)).toBe("PREMIUM");
    expect((await db.webhookEvent.findFirst({ where: { type: "refund.processed" } }))?.status).toBe("FAILED");
    pending.refund.status = "processed";
    expect(await deliver(event)).toBe("processed");
    expect(await plan(user.id)).toBe("FREE");
  });

  it("does not call a part refund full because another payment was refunded in full", async () => {
    const { user, subscriptionId, paymentId } = await premium();
    const second = fake.charge(subscriptionId, { end: now() + 60 * DAY }).payment.id;
    fake.refund(paymentId, { amount: 5_000 });
    fake.refund(second);
    await db.payment.updateMany({ data: { periodEnd: new Date() } });
    fake.invoices.forEach((invoice) => { if (invoice.payment_id === paymentId) invoice.billing_end = now() - DAY; });
    expect(await syncForUser(user.id)).toEqual({ active: false });
    const [part, full] = [outbox.find((mail) => mail.text.includes(paymentId))!, outbox.find((mail) => mail.text.includes(second))!];
    expect(part.text).toContain("₹50.00 of your ₹249.00");
    expect(part.text).not.toContain("in full");
    expect(full.text).toContain("refunded in full");
  });

  it("ignores a refund of a payment that is not for a subscription", async () => {
    const { user } = await premium();
    fake.payments.set("pay_shop", { id: "pay_shop", amount: 24900, currency: "INR", status: "captured", invoice_id: null, created_at: now() });
    expect(await deliver(refunded("pay_shop"))).toBe("ignored");
    expect(await plan(user.id)).toBe("PREMIUM");
  });
});

describe("repeated, late and out-of-order refund events", () => {
  it("applies one event delivered eight times in parallel once", async () => {
    const { user, paymentId } = await premium();
    const event = refunded(paymentId);
    const results = await Promise.allSettled(Array.from({ length: 8 }, () => deliver(event)));
    expect(results.filter((result) => result.status === "fulfilled" && result.value === "processed")).toHaveLength(1);
    expect(await deliver(event)).toBe("duplicate");
    expect(await plan(user.id)).toBe("FREE");
    expect([await audited("payment.refunded"), await audited("subscription.ended_by_refund"), outbox.length]).toEqual([1, 1, 1]);
  });

  it("tells the customer once when the same refund comes as a second event", async () => {
    const { paymentId, subscriptionId } = await premium();
    const refund = fake.refund(paymentId);
    await deliver(fake.webhook("refund.processed", refund));
    const { currentPeriodEnd } = await row(subscriptionId);
    await deliver(fake.webhook("refund.processed", refund, { at: now() + 5 }));
    expect([await audited("payment.refunded"), outbox.length, cancels()]).toEqual([1, 1, 1]);
    expect((await row(subscriptionId)).currentPeriodEnd).toEqual(currentPeriodEnd);
  });

  it("finds the payment itself when the event does not carry it", async () => {
    const { user, paymentId } = await premium();
    await db.payment.deleteMany();
    expect(await deliver(fake.webhook("refund.processed", { refund: fake.refund(paymentId).refund }))).toBe("processed");
    expect(await plan(user.id)).toBe("FREE");
  });

  it("ends Premium when the event arrives two days late", async () => {
    const { user, paymentId } = await premium();
    await deliver(refunded(paymentId, {}, now() - 2 * DAY));
    expect(await plan(user.id)).toBe("FREE");
  });

  it("is not undone by a late or repeated charge event, a sync or the old checkout reply", async () => {
    const { user, charged, paymentId } = await premium();
    const captured = { ...charged.payment, status: "captured" };
    await deliver(refunded(paymentId));
    await deliver(fake.webhook("subscription.charged", { ...charged, payment: captured, subscription: { ...charged.subscription, status: "active" } }, { at: now() + 9 }));
    await deliver(fake.webhook("payment.captured", { payment: captured }));
    expect(await plan(user.id)).toBe("FREE");
    expect(await syncForUser(user.id)).toEqual({ active: false });
    expect(await audited("subscription.ended_by_refund")).toBe(1);
  });

  it("never gives Premium when the refund arrives before the charge", async () => {
    const user = await makeUser();
    const { subscriptionId } = await beginSubscription(user.id);
    const charged = fake.charge(subscriptionId);
    const captured = { ...charged.payment };
    const event = fake.webhook("subscription.charged", { ...charged, payment: captured, subscription: { ...charged.subscription } });
    await deliver(refunded(charged.payment.id));
    expect(await deliver(event)).toBe("processed");
    expect(await plan(user.id)).toBe("FREE");
    expect((await paymentRow(charged.payment.id)).status).toBe("REFUNDED");
    // No Premium was lost, so the message does not say that it ended.
    expect(outbox.map((mail) => mail.subject).join()).not.toContain("Premium has ended");
  });

  it("does not turn Premium on for a refunded payment sent back through checkout", async () => {
    const user = await makeUser();
    const { subscriptionId } = await beginSubscription(user.id);
    const { payment, signature } = fake.charge(subscriptionId);
    fake.refund(payment.id);
    expect(await confirmCheckout(user.id, { paymentId: payment.id, signature })).toEqual({ active: false });
  });

  it("finds a refund whose event was missed when the subscription is next checked", async () => {
    const { user, paymentId } = await premium();
    fake.refund(paymentId);
    expect(await syncForUser(user.id)).toEqual({ active: false });
    expect(await syncForUser(user.id)).toEqual({ active: false });
    expect([(await paymentRow(paymentId)).status, outbox.length, cancels()]).toEqual(["REFUNDED", 1, 1]);
  });
});

describe("which month was paid back", () => {
  it("keeps Premium when an earlier month is refunded and this one is paid", async () => {
    const { user, subscriptionId, paymentId } = await premium();
    const end = now() + 60 * DAY;
    await deliver(fake.webhook("subscription.charged", fake.charge(subscriptionId, { end })));
    await deliver(refunded(paymentId));
    expect((await getEntitlements(db, user.id)).paidUntil?.getTime()).toBe(end * 1000);
    expect([(await row(subscriptionId)).status, cancels(), (await paymentRow(paymentId)).status]).toEqual(["ACTIVE", 0, "REFUNDED"]);
    expect(outbox[0]!.text).toContain("Premium stays on");
  });

  it("knows about this month's payment even if its event has not arrived", async () => {
    const { user, subscriptionId, paymentId } = await premium();
    fake.charge(subscriptionId, { end: now() + 60 * DAY });
    await deliver(refunded(paymentId));
    expect(await plan(user.id)).toBe("PREMIUM");
    expect(cancels()).toBe(0);
  });

  it("leaves no days of grace when the last paid month is refunded during a retry", async () => {
    const { user, subscriptionId, paymentId } = await premium();
    await db.subscription.updateMany({ data: { status: "PENDING", currentPeriodEnd: new Date(Date.now() - DAY * 1000) } });
    await db.payment.updateMany({ data: { periodEnd: new Date(Date.now() - DAY * 1000) } });
    fake.invoices.forEach((invoice) => { if (invoice.subscription_id === subscriptionId) invoice.billing_end = now() - DAY; });
    expect(await plan(user.id)).toBe("PREMIUM");
    await deliver(refunded(paymentId));
    expect(await plan(user.id)).toBe("FREE");
  });
});

describe("when something else goes wrong", () => {
  it("ends Premium even if Razorpay cannot be told to stop, and tries that again", async () => {
    const { user, subscriptionId, paymentId } = await premium();
    const event = refunded(paymentId);
    const cancel = vi.spyOn(fake.subscriptions, "get").mockImplementation((id) => {
      const subscription = Map.prototype.get.call(fake.subscriptions, id);
      return fake.requests.at(-1)?.endsWith("/cancel") ? undefined : subscription;
    });
    await expect(deliver(event)).rejects.toMatchObject({ status: 502 });
    expect(await plan(user.id)).toBe("FREE");
    expect(outbox).toHaveLength(1);
    cancel.mockRestore();
    expect(fake.subscriptions.get(subscriptionId)!.status).toBe("active");
    expect(await deliver(event)).toBe("processed");
    expect(fake.subscriptions.get(subscriptionId)!.status).toBe("cancelled");
    expect([outbox.length, await audited("subscription.ended_by_refund")]).toEqual([1, 1]);
  });

  it("asks an admin to look when Razorpay refuses to stop the renewal", async () => {
    const { user, subscriptionId, paymentId } = await premium();
    fake.subscriptions.get(subscriptionId)!.cancelled = true;
    expect(await deliver(refunded(paymentId))).toBe("processed");
    expect([await plan(user.id), await audited("subscription.cancel_failed")]).toEqual(["FREE", 1]);
  });

  it("still ends Premium when the email cannot be sent, and writes that down", async () => {
    const { user, paymentId } = await premium();
    const push = vi.spyOn(outbox, "push").mockImplementation(() => { throw new Error("mailbox unavailable"); });
    expect(await deliver(refunded(paymentId))).toBe("processed");
    push.mockRestore();
    expect(await plan(user.id)).toBe("FREE");
    await vi.waitFor(async () => expect(await audited("payment.refund_email_failed")).toBe(1));
  });

  it("answers Razorpay without waiting for a slow mail server", async () => {
    const { user, paymentId } = await premium();
    const send = vi.spyOn(mailer, "sendMail").mockReturnValue(new Promise(() => {}));
    expect(await deliver(refunded(paymentId))).toBe("processed");
    expect(send).toHaveBeenCalledTimes(1);
    send.mockRestore();
    expect(await plan(user.id)).toBe("FREE");
  });

  it("raises no alarm when two refund events stop the renewal at the same time", async () => {
    const { user, paymentId } = await premium();
    const refund = fake.refund(paymentId);
    await Promise.all([1, 2, 3].map((n) => deliver(fake.webhook("refund.processed", refund, { at: now() - n }))));
    expect([await plan(user.id), await audited("subscription.cancel_failed"), outbox.length]).toEqual(["FREE", 0, 1]);
  });

  it("stays consistent while invoices, PDFs and plan checks run at the same moment", async () => {
    const { user, paymentId } = await premium();
    const { id } = await make(user.id, 1);
    const event = refunded(paymentId);
    let done = false;
    const started: { after: boolean; saved: Promise<boolean> }[] = [];
    const finish = deliver(event).then(() => { done = true; });
    for (let n = 0; !done || n < 12; n++) {
      started.push({ after: done, saved: createInvoice(user.id, invoiceInput({ number: `C-${n}` }), crypto.randomUUID()).then(() => true, (error: { code?: string }) => { expect(error.code).toBe("QUOTA_EXCEEDED"); return false; }) });
      const { plan: seen, watermark } = await getEntitlements(db, user.id);
      expect(watermark).toBe(seen === "FREE");
      if (done) expect(seen).toBe("FREE");
    }
    await finish;
    const results = await Promise.all(started.map(async ({ after, saved }) => ({ after, saved: await saved })));
    const usage = (await db.invoiceUsage.findFirstOrThrow()).count;
    expect(usage).toBe(await db.invoice.count());
    // Once the refund is in, nothing goes past five.
    if (usage > 5) expect(results.filter((result) => result.after && result.saved)).toHaveLength(0);
    await expect(createInvoice(user.id, invoiceInput({ number: "LAST" }), crypto.randomUUID())).rejects.toMatchObject({ code: "QUOTA_EXCEEDED" });
    expect(await watermarked(user.id, id)).toBe(true);
  });
});
