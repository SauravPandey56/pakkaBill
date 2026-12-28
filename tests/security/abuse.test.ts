import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { POST as adminSync } from "@/app/api/admin/subscriptions/[id]/sync/route";
import { PATCH as adminUser } from "@/app/api/admin/users/[id]/route";
import { POST as confirm } from "@/app/api/billing/confirm/route";
import { POST as subscribe } from "@/app/api/billing/subscribe/route";
import { POST as sync } from "@/app/api/billing/sync/route";
import { GET as getAsset, PUT as putAsset } from "@/app/api/business/assets/[kind]/route";
import { GET as pdf } from "@/app/api/invoices/[id]/pdf/route";
import { GET as read } from "@/app/api/invoices/[id]/route";
import { GET as list, POST as create } from "@/app/api/invoices/route";
import { POST as webhook } from "@/app/api/webhooks/razorpay/route";
import { brand } from "@/config/brand";
import { getDb } from "@/lib/db";
let db: Awaited<ReturnType<typeof getDb>>;
beforeAll(async () => { db = await getDb(); });
import { resetEnvCache } from "@/lib/env";
import { safeNextPath } from "@/modules/auth/session";
import { getEntitlements } from "@/modules/subscription/entitlements";
import { outbox, register, TestClient } from "../setup/client";
import { FakeRazorpay } from "../setup/fake-razorpay";
import { invoiceBody, item, makeUser } from "../setup/fixtures";
import { readPdf } from "../setup/pdf";

const key = () => ({ "idempotency-key": crypto.randomUUID() });
const WATERMARK = `Made with ${brand.name} Free`;

let fake: FakeRazorpay;
beforeAll(async () => {
  fake = new FakeRazorpay();
  process.env.RAZORPAY_API_BASE = await fake.start();
  resetEnvCache();
});
afterAll(() => fake.stop());

async function withInvoice(email: string) {
  const client = await register(email);
  const { json } = await client.call(create, { body: invoiceBody(), headers: key() });
  return { client, params: { id: json.id as string } };
}

describe("plan bypass", () => {
  it("watermarks a free PDF whatever the request says", async () => {
    const { client, params } = await withInvoice("a@pakka.test");
    for (const path of ["/api?watermark=false&plan=PREMIUM", "/api?watermark=0&copies=3", "/api?inline=1&templateKey=band"]) {
      const file = await client.call(pdf, { params, path, headers: { "x-plan": "PREMIUM", cookie: `plan=PREMIUM; pb_session=${client.cookies.get("pb_session")}` } });
      const { pages } = await readPdf(new Uint8Array(await file.response.arrayBuffer()));
      for (const page of pages) expect(page).toContain(WATERMARK);
    }
  });
  it("ignores plan, total and owner fields in the body", async () => {
    const client = await register("a@pakka.test");
    const other = await makeUser();
    await client.call(create, { headers: key(), body: { ...invoiceBody(), plan: "PREMIUM", watermark: false, grandTotal: "1.00", userId: other.id, id: "chosen" } });
    const row = await db.invoice.findFirstOrThrow({ include: { user: true } });
    expect(row.user.email).toBe("a@pakka.test");
    expect(row.grandTotal.toString()).toBe("3540");
    expect(row.id).not.toBe("chosen");
  });
  it("refuses a logo upload on the free plan", async () => {
    const client = await register("a@pakka.test");
    const image = await sharp({ create: { width: 10, height: 10, channels: 3, background: "red" } }).png().toBuffer();
    expect((await client.call(putAsset, { method: "PUT", params: { kind: "logo" }, raw: new Uint8Array(image) })).json.error.code).toBe("PREMIUM_REQUIRED");
  });
});

describe("forged payments", () => {
  async function started(email: string) {
    const client = await register(email);
    const { json } = await client.call(subscribe, { method: "POST" });
    return { client, subscriptionId: json.subscriptionId as string };
  }
  const premium = () => db.subscription.count({ where: { currentPeriodEnd: { not: null } } });

  it("rejects an invented signature and records the attempt", async () => {
    const { client } = await started("a@pakka.test");
    const result = await client.call(confirm, { body: { razorpay_payment_id: "pay_fake", razorpay_signature: "a".repeat(64) } });
    expect([result.status, result.json.error.code]).toEqual([400, "BAD_SIGNATURE"]);
    expect(await premium()).toBe(0);
    expect(await db.auditLog.count({ where: { action: "payment.bad_signature" } })).toBe(1);
  });
  it("rejects another customer's genuine payment", async () => {
    const [a, b] = [await started("a@pakka.test"), await started("b@pakka.test")];
    const { payment, signature } = fake.charge(a.subscriptionId);
    const stolen = await b.client.call(confirm, { body: { razorpay_payment_id: payment.id, razorpay_signature: signature, razorpay_subscription_id: a.subscriptionId } });
    expect(stolen.json.error.code).toBe("BAD_SIGNATURE");
    expect(await premium()).toBe(0);
  });
  it("rejects a webhook whose body was changed after signing", async () => {
    const { subscriptionId } = await started("a@pakka.test");
    const event = fake.webhook("subscription.charged", fake.charge(subscriptionId, { amount: 100 }));
    const result = await new TestClient().call(webhook, { raw: event.raw.replace('"amount":100', '"amount":24900'), headers: event.headers });
    expect(result.status).toBe(401);
    expect(await db.webhookEvent.count()).toBe(0);
  });
  it("rejects a webhook signed with the API secret, without a signature, or long out of date", async () => {
    const { subscriptionId } = await started("a@pakka.test");
    const charged = fake.charge(subscriptionId);
    const post = (event: { raw: string; headers: Record<string, string> }, extra: Record<string, string | null> = {}) =>
      new TestClient().call(webhook, { raw: event.raw, headers: { ...event.headers, ...extra } });
    const wrongSecret = new FakeRazorpay("x", "rzp_test_secret").webhook("subscription.charged", charged);
    expect((await post(wrongSecret)).status).toBe(401);
    expect((await post(fake.webhook("subscription.charged", charged), { "x-razorpay-signature": null })).status).toBe(401);
    expect((await post(fake.webhook("subscription.charged", charged, { at: Math.floor(Date.now() / 1000) - 30 * 86_400 }))).json.error.code).toBe("STALE_EVENT");
    expect(await premium()).toBe(0);
  });
});

describe("forged refunds", () => {
  async function onPremium(email: string) {
    const client = await register(email);
    const { json } = await client.call(subscribe, { method: "POST" });
    const { payment, signature } = fake.charge(json.subscriptionId);
    const body = { razorpay_payment_id: payment.id, razorpay_signature: signature };
    expect((await client.call(confirm, { body })).json).toEqual({ active: true });
    return { client, paymentId: payment.id, body };
  }
  const isPremium = async (email: string) => (await getEntitlements(db, (await db.user.findUniqueOrThrow({ where: { email } })).id)).plan === "PREMIUM";
  const post = (event: { raw: string; headers: Record<string, string> }, headers: Record<string, string | null> = {}, client = new TestClient()) =>
    client.call(webhook, { raw: event.raw, headers: { ...event.headers, ...headers } });

  it("refuses a refund event that is unsigned, signed with another secret, changed, or old", async () => {
    const { client, paymentId } = await onPremium("a@pakka.test");
    const part = fake.refund(paymentId, { amount: 100 });
    const event = fake.webhook("refund.processed", part);
    expect((await post(event, { "x-razorpay-signature": null })).status).toBe(401);
    expect((await post(event, { "x-razorpay-signature": null }, client)).status).toBe(401);
    expect((await post(new FakeRazorpay("x", "rzp_test_secret").webhook("refund.processed", part))).status).toBe(401);
    expect((await post({ ...event, raw: event.raw.replace('"amount":100', '"amount":24900') })).status).toBe(401);
    expect((await post(fake.webhook("refund.processed", part, { at: Math.floor(Date.now() / 1000) - 30 * 86_400 }))).json.error.code).toBe("STALE_EVENT");
    expect([await isPremium("a@pakka.test"), await db.webhookEvent.count(), outbox.filter((mail) => /refund/.test(mail.subject)).length]).toEqual([true, 0, 0]);
  });
  it("goes by the amounts Razorpay lists, not by those in a signed event", async () => {
    const { paymentId } = await onPremium("a@pakka.test");
    const { refund, payment } = fake.refund(paymentId, { amount: 100 });
    const inflated = fake.webhook("refund.processed", { refund: { ...refund, amount: 24_900 }, payment: { ...payment, status: "refunded", amount_refunded: 24_900, refund_status: "full" } });
    expect((await post(inflated)).json).toEqual({ outcome: "processed" });
    expect(await isPremium("a@pakka.test")).toBe(true);
    expect(await db.payment.findFirst()).toMatchObject({ status: "CAPTURED", refundedPaise: 100 });
  });
  it("takes no word from the browser about a refund, in either direction", async () => {
    const { client, body, paymentId } = await onPremium("a@pakka.test");
    const claim = { refunded: true, refundedPaise: 24_900, amount_refunded: 24_900, status: "refunded" };
    await client.call(confirm, { body: { ...body, ...claim } });
    await client.call(sync, { body: claim });
    expect(await isPremium("a@pakka.test")).toBe(true);

    fake.refund(paymentId);
    expect((await post(fake.webhook("refund.processed", { refund: fake.refunds.at(-1), payment: fake.payments.get(paymentId) }))).status).toBe(200);
    const denial = { refunded: false, refundedPaise: 0, amount_refunded: 0, status: "captured", plan: "PREMIUM" };
    await client.call(confirm, { body: { ...body, ...denial } });
    expect((await client.call(sync, { body: denial })).json).toEqual({ active: false });
    expect(await isPremium("a@pakka.test")).toBe(false);
  });
  it("ends only the plan of the customer who was refunded", async () => {
    const [a] = [await onPremium("a@pakka.test"), await onPremium("b@pakka.test")];
    await post(fake.webhook("refund.processed", fake.refund(a.paymentId)));
    expect([await isPremium("a@pakka.test"), await isPremium("b@pakka.test")]).toEqual([false, true]);
    expect(outbox.filter((mail) => /refund/.test(mail.subject)).map((mail) => mail.to)).toEqual(["a@pakka.test"]);
  });
});

describe("uploads", () => {
  const upload = async (raw: Uint8Array<ArrayBuffer> | string) => {
    const client = await register("a@pakka.test");
    return client.call(putAsset, { method: "PUT", params: { kind: "signature" }, raw, headers: { "content-type": "image/png" } });
  };
  it.each([
    ["SVG with a script", '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], ["HTML", "<html><script>1</script></html>"], ["an empty file", ""],
    ["a PNG header with garbage", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])],
  ])("refuses %s labelled as PNG", async (_name, raw) => {
    expect((await upload(raw)).json.error.code).toBe("BAD_IMAGE");
    expect(await db.businessAsset.count()).toBe(0);
  });
  it("refuses files over 1 MB even without a length header", async () => {
    expect((await upload(new Uint8Array(1024 * 1024 + 1))).status).toBe(413);
  });
  it("refuses an image that expands to a huge size", async () => {
    const bomb = await sharp({ create: { width: 8000, height: 8000, channels: 3, background: "white" } }).png({ compressionLevel: 9 }).toBuffer();
    expect(bomb.length).toBeLessThan(1024 * 1024);
    expect((await upload(new Uint8Array(bomb))).json.error.code).toBe("BAD_IMAGE");
  });
  it("drops anything appended to a real image", async () => {
    const image = await sharp({ create: { width: 20, height: 20, channels: 3, background: "blue" } }).png().toBuffer();
    expect((await upload(new Uint8Array(Buffer.concat([image, Buffer.from("<script>alert(1)</script>")])))).status).toBe(200);
    const { bytes } = await db.businessAsset.findFirstOrThrow();
    expect(Buffer.from(bytes).includes("<script>")).toBe(false);
  });
  it("404s on unknown asset kinds", async () => {
    const client = await register("a@pakka.test");
    expect((await client.call(getAsset, { params: { kind: "../../etc/passwd" } })).status).toBe(404);
  });
});

describe("admin access", () => {
  it("is refused to visitors and ordinary users, whatever they send", async () => {
    const target = await makeUser();
    const params = { id: target.id };
    const body = { action: "set_role", role: "ADMIN", username: "mallory.desk" };
    expect((await new TestClient().call(adminUser, { method: "PATCH", params, body })).status).toBe(401);
    const user = await register("a@pakka.test");
    expect((await user.call(adminUser, { method: "PATCH", params, body, headers: { "x-role": "ADMIN" } })).status).toBe(403);
    expect((await user.call(adminSync, { method: "POST", params })).status).toBe(403);
    expect(await db.user.count({ where: { role: "ADMIN" } })).toBe(0);
  });
  it("ends the moment the role is removed", async () => {
    const admin = await register("a@pakka.test");
    await db.user.updateMany({ data: { role: "ADMIN" } });
    const params = { id: (await makeUser()).id };
    expect((await admin.call(adminUser, { method: "PATCH", params, body: { action: "sign_out" } })).status).toBe(200);
    await db.user.updateMany({ data: { role: "USER" } });
    expect((await admin.call(adminUser, { method: "PATCH", params, body: { action: "sign_out" } })).status).toBe(403);
  });
});

describe("injection", () => {
  it("treats SQL and markup as plain text", async () => {
    const client = await register("a@pakka.test");
    const nasty = `'; DROP TABLE "Invoice"; --<img src=x onerror=alert(1)>`;
    const { json } = await client.call(create, { headers: key(), body: invoiceBody({ customer: { name: nasty }, items: [item({ name: nasty })] }) });
    expect((await client.call(read, { params: { id: json.id } })).json.invoice.customer.name).toBe(nasty);
    expect((await client.call(list, { path: `/api/invoices?search=${encodeURIComponent("' OR 1=1 --")}` })).json.total).toBe(0);
    expect((await client.call(list, { path: `/api/invoices?search=${encodeURIComponent("'; DROP TABLE")}` })).json.total).toBe(1);
  });
  it.each([
    ["/dashboard/invoices?page=2", "/dashboard/invoices?page=2"], ["//evil.test", "/dashboard"], ["/\\evil.test", "/dashboard"], ["https://evil.test", "/dashboard"], ["/a\\b", "/dashboard"], ["/\tx", "/dashboard"], ["javascript:alert(1)", "/dashboard"], [null, "/dashboard"],
  ])("sends %j after sign-in to %s", (next, expected) => expect(safeNextPath(next)).toBe(expected));
  it("does not leak internals when something breaks", async () => {
    const client = await register("a@pakka.test");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const spy = vi.spyOn(db.invoice, "findMany").mockRejectedValueOnce(new Error("password=hunter2 at 10.0.0.5"));
    const result = await client.call(list);
    expect(result.status).toBe(500);
    expect(JSON.stringify(result.json)).not.toMatch(/hunter2|10\.0\.0\.5/);
    spy.mockRestore();
    log.mockRestore();
  });
});
