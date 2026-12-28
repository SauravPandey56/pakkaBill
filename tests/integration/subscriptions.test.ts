import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
let db: Awaited<ReturnType<typeof getDb>>;
beforeAll(async () => { db = await getDb(); });
import { resetEnvCache } from "@/lib/env";
import { handleRazorpayWebhook } from "@/modules/payment/webhook";
import { getEntitlements, grantsPremium } from "@/modules/subscription/entitlements";
import { beginSubscription, cancelSubscription, confirmCheckout, syncForUser } from "@/modules/subscription/service";
import { FakeRazorpay } from "../setup/fake-razorpay";
import { makePremium, makeUser } from "../setup/fixtures";

let fake: FakeRazorpay;
beforeAll(async () => {
  fake = new FakeRazorpay();
  process.env.RAZORPAY_API_BASE = await fake.start();
  resetEnvCache();
});
afterAll(() => fake.stop());
beforeEach(() => {
  fake.failNext = 0;
  fake.plan.item.amount = 24900;
  fake.requests = [];
});

const plan = async (userId: string) => (await getEntitlements(db, userId)).plan;
const row = (providerSubscriptionId: string) => db.subscription.findUniqueOrThrow({ where: { providerSubscriptionId } });
const deliver = ({ raw, headers }: ReturnType<FakeRazorpay["webhook"]>) =>
  handleRazorpayWebhook(Buffer.from(raw), headers["x-razorpay-signature"], headers["x-razorpay-event-id"]);
const now = () => Math.floor(Date.now() / 1000);

async function subscribed() {
  const user = await makeUser();
  const { subscriptionId } = await beginSubscription(user.id);
  return { user, subscriptionId };
}

describe("entitlement window", () => {
  const at = new Date("2026-12-25T00:00:00Z");
  const days = (n: number) => new Date(at.getTime() + n * 86_400_000);
  it.each([
    ["ACTIVE", 5, false, true], ["ACTIVE", -2, false, true], ["ACTIVE", -4, false, false], ["PENDING", -2, false, true],
    ["ACTIVE", -1, true, false], ["CANCELLED", 5, true, true], ["CANCELLED", -1, false, false], ["HALTED", -1, false, false], ["EXPIRED", -1, false, false],
  ] as const)("%s ending in %i days, cancelling %s: %s", (status, offset, cancelAtPeriodEnd, expected) => {
    expect(grantsPremium({ status, currentPeriodEnd: days(offset), cancelAtPeriodEnd }, at)).toBe(expected);
  });
  it("never grants a subscription that has not been charged", () => {
    expect(grantsPremium({ status: "ACTIVE", currentPeriodEnd: null, cancelAtPeriodEnd: false }, at)).toBe(false);
  });
});

describe("checkout", () => {
  it("does not grant Premium when a subscription is only created", async () => {
    const { user, subscriptionId } = await subscribed();
    expect(await plan(user.id)).toBe("FREE");
    expect((await row(subscriptionId)).status).toBe("CREATED");
  });
  it("grants Premium after a verified, captured payment", async () => {
    const { user, subscriptionId } = await subscribed();
    const { payment, signature } = fake.charge(subscriptionId);
    expect(await confirmCheckout(user.id, { paymentId: payment.id, signature })).toEqual({ active: true });
    expect(await db.payment.findFirst()).toMatchObject({ status: "CAPTURED", amountPaise: 24900, userId: user.id });
  });
  it("waits when the payment is authorised but not captured", async () => {
    const { user, subscriptionId } = await subscribed();
    const { payment, signature } = fake.charge(subscriptionId, { status: "authorized" });
    expect(await confirmCheckout(user.id, { paymentId: payment.id, signature })).toEqual({ active: false });
    expect(await plan(user.id)).toBe("FREE");
  });
  it("refuses a payment for the wrong amount", async () => {
    const { user, subscriptionId } = await subscribed();
    const { payment, signature } = fake.charge(subscriptionId, { amount: 100 });
    expect(await confirmCheckout(user.id, { paymentId: payment.id, signature })).toEqual({ active: false });
    expect(await db.auditLog.count({ where: { action: "payment.amount_mismatch" } })).toBe(1);
  });
  it("reuses the open subscription when checkout is retried", async () => {
    const { user, subscriptionId } = await subscribed();
    expect((await beginSubscription(user.id)).subscriptionId).toBe(subscriptionId);
    expect(await db.subscription.count()).toBe(1);
  });
  it("creates one subscription when two tabs start at once", async () => {
    const user = await makeUser();
    const results = await Promise.all([1, 2, 3].map(() => beginSubscription(user.id)));
    expect(new Set(results.map((r) => r.subscriptionId)).size).toBe(1);
    expect(await db.subscription.count()).toBe(1);
  });
  it("refuses a second subscription while one is active", async () => {
    const { user, subscriptionId } = await subscribed();
    const { payment, signature } = fake.charge(subscriptionId);
    await confirmCheckout(user.id, { paymentId: payment.id, signature });
    await expect(beginSubscription(user.id)).rejects.toMatchObject({ code: "ALREADY_SUBSCRIBED" });
  });
  it("refuses to sell when the provider plan has a different price", async () => {
    fake.plan.item.amount = 19900;
    await expect(beginSubscription((await makeUser()).id)).rejects.toMatchObject({ code: "PLAN_MISMATCH" });
  });
  it("reports a provider outage without leaving a record behind", async () => {
    fake.failNext = 1;
    await expect(beginSubscription((await makeUser()).id)).rejects.toMatchObject({ status: 502 });
    expect(await db.subscription.count()).toBe(0);
  });
});

describe("webhooks", () => {
  it("activates, renews and records each payment once", async () => {
    const { user, subscriptionId } = await subscribed();
    const first = fake.charge(subscriptionId);
    expect(await deliver(fake.webhook("subscription.charged", first))).toBe("processed");
    expect(await plan(user.id)).toBe("PREMIUM");
    const laterEnd = now() + 60 * 86_400;
    const second = fake.charge(subscriptionId, { end: laterEnd });
    await deliver(fake.webhook("subscription.charged", second));
    expect((await row(subscriptionId)).currentPeriodEnd?.getTime()).toBe(laterEnd * 1000);
    expect(await db.payment.count()).toBe(2);
  });
  it("renews at the price the customer agreed to after the price has changed", async () => {
    const { user, subscriptionId } = await subscribed();
    await db.subscription.update({ where: { providerSubscriptionId: subscriptionId }, data: { amountPaise: 19_900 } });
    // Neither today's price nor any other amount buys a month of this subscription.
    for (const amount of [24_900, 19_899, 1]) await deliver(fake.webhook("subscription.charged", fake.charge(subscriptionId, { amount })));
    expect(await plan(user.id)).toBe("FREE");
    expect(await db.auditLog.count({ where: { action: "payment.amount_mismatch" } })).toBe(3);
    await deliver(fake.webhook("subscription.charged", fake.charge(subscriptionId, { amount: 19_900 })));
    expect(await plan(user.id)).toBe("PREMIUM");
  });
  it("treats a repeated event as a duplicate", async () => {
    const { subscriptionId } = await subscribed();
    const event = fake.webhook("subscription.charged", fake.charge(subscriptionId));
    expect(await deliver(event)).toBe("processed");
    expect(await deliver(event)).toBe("duplicate");
    expect(await db.webhookEvent.count()).toBe(1);
    expect(await db.payment.count()).toBe(1);
  });
  it("applies an event delivered eight times in parallel once", async () => {
    const { subscriptionId } = await subscribed();
    const event = fake.webhook("subscription.charged", fake.charge(subscriptionId));
    const results = await Promise.all(Array.from({ length: 8 }, () => deliver(event)));
    expect(results.filter((r) => r === "processed")).toHaveLength(1);
    expect(await db.auditLog.count({ where: { action: "subscription.period_paid" } })).toBe(1);
  });
  it("catches a replay sent under a new event id", async () => {
    const { subscriptionId } = await subscribed();
    const event = fake.webhook("subscription.charged", fake.charge(subscriptionId));
    await deliver(event);
    expect(await deliver({ ...event, headers: { ...event.headers, "x-razorpay-event-id": "evt_forged" } })).toBe("duplicate");
  });
  it("does not add paid time when a renewal fails", async () => {
    const { subscriptionId } = await subscribed();
    await deliver(fake.webhook("subscription.charged", fake.charge(subscriptionId), { at: now() - 10 }));
    const before = (await row(subscriptionId)).currentPeriodEnd;
    const failed = fake.charge(subscriptionId, { status: "failed" });
    // Razorpay has already moved its cycle forward here.
    await deliver(fake.webhook("subscription.pending", { subscription: { ...failed.subscription, status: "pending", current_end: now() + 90 * 86_400 } }));
    await deliver(fake.webhook("payment.failed", { payment: failed.payment }));
    expect(await row(subscriptionId)).toMatchObject({ status: "PENDING", currentPeriodEnd: before });
    expect(await db.payment.findFirst({ where: { status: "FAILED" } })).toMatchObject({ errorDescription: "Payment was declined by the bank" });
  });
  it("recovers when a failed renewal is paid later", async () => {
    const { subscriptionId } = await subscribed();
    const charged = fake.charge(subscriptionId);
    await deliver(fake.webhook("subscription.halted", { subscription: { ...charged.subscription, status: "halted" } }, { at: now() - 20 }));
    expect((await row(subscriptionId)).status).toBe("HALTED");
    await deliver(fake.webhook("subscription.charged", charged, { at: now() }));
    expect((await row(subscriptionId)).status).toBe("ACTIVE");
  });
  it("ignores events that arrive out of order", async () => {
    const { subscriptionId } = await subscribed();
    const charged = fake.charge(subscriptionId);
    await deliver(fake.webhook("subscription.charged", charged, { at: now() }));
    await deliver(fake.webhook("subscription.authenticated", { subscription: { ...charged.subscription, status: "authenticated" } }, { at: now() - 60 }));
    expect((await row(subscriptionId)).status).toBe("ACTIVE");
    await deliver(fake.webhook("subscription.cancelled", { subscription: { ...charged.subscription, status: "cancelled" } }, { at: now() + 1 }));
    await deliver(fake.webhook("subscription.activated", { subscription: { ...charged.subscription, status: "active" } }, { at: now() + 2 }));
    expect((await row(subscriptionId)).status).toBe("CANCELLED");
  });
  it("never lets a late failure undo a captured payment", async () => {
    const { subscriptionId } = await subscribed();
    const { payment } = fake.charge(subscriptionId);
    await deliver(fake.webhook("payment.captured", { payment }));
    await deliver(fake.webhook("payment.failed", { payment: { ...payment, status: "failed" } }));
    expect((await db.payment.findFirst())?.status).toBe("CAPTURED");
  });
  it("retries after an internal failure", async () => {
    const { subscriptionId } = await subscribed();
    const { payment } = fake.charge(subscriptionId, { status: "failed" });
    const event = fake.webhook("payment.failed", { payment });
    fake.failNext = 1;
    await expect(deliver(event)).rejects.toMatchObject({ status: 502 });
    expect((await db.webhookEvent.findFirst())?.status).toBe("FAILED");
    expect(await deliver(event)).toBe("processed");
  });
  it("ignores unknown subscriptions, other plans and unrelated events", async () => {
    const { subscriptionId } = await subscribed();
    const charged = fake.charge(subscriptionId);
    expect(await deliver(fake.webhook("subscription.charged", { ...charged, subscription: { ...charged.subscription, id: "sub_unknown" } }))).toBe("ignored");
    expect(await deliver(fake.webhook("subscription.charged", { ...charged, subscription: { ...charged.subscription, plan_id: "plan_other" } }))).toBe("ignored");
    expect(await deliver(fake.webhook("order.paid", {}))).toBe("ignored");
    expect(await db.payment.count()).toBe(0);
  });
  it("stores no contact details", async () => {
    const { subscriptionId } = await subscribed();
    await deliver(fake.webhook("subscription.charged", fake.charge(subscriptionId)));
    expect(JSON.stringify(await db.webhookEvent.findFirst())).not.toMatch(/payer@example|99999/);
  });
});

describe("cancel, expiry and sync", () => {
  it("keeps Premium until the paid period ends", async () => {
    const { user, subscriptionId } = await subscribed();
    await deliver(fake.webhook("subscription.charged", fake.charge(subscriptionId)));
    expect((await cancelSubscription(user.id)).paidUntil).toBeInstanceOf(Date);
    expect((await row(subscriptionId)).cancelAtPeriodEnd).toBe(true);
    expect(await plan(user.id)).toBe("PREMIUM");
    const later = new Date((await row(subscriptionId)).currentPeriodEnd!.getTime() + 1000);
    expect((await getEntitlements(db, user.id, later)).plan).toBe("FREE");
  });
  it("can subscribe again after the old one has ended", async () => {
    const { user, subscriptionId } = await subscribed();
    await deliver(fake.webhook("subscription.cancelled", { subscription: { ...fake.subscriptions.get(subscriptionId), status: "cancelled" } }));
    expect((await beginSubscription(user.id)).subscriptionId).not.toBe(subscriptionId);
  });
  it("replaces a halted subscription with a new one", async () => {
    const { user, subscriptionId } = await subscribed();
    fake.subscriptions.get(subscriptionId)!.status = "halted";
    expect((await beginSubscription(user.id)).subscriptionId).not.toBe(subscriptionId);
    expect((await row(subscriptionId)).status).toBe("CANCELLED");
  });
  it("repairs a missed webhook on sync", async () => {
    const { user, subscriptionId } = await subscribed();
    fake.charge(subscriptionId);
    expect(await plan(user.id)).toBe("FREE");
    expect(await syncForUser(user.id)).toEqual({ active: true });
    expect(await syncForUser(user.id)).toEqual({ active: true });
    expect(await db.payment.count()).toBe(1);
  });
  it("does not mix up two users", async () => {
    const [a, b] = [await makeUser(), await makeUser()];
    await makePremium(a.id);
    expect([await plan(a.id), await plan(b.id)]).toEqual(["PREMIUM", "FREE"]);
  });
});
