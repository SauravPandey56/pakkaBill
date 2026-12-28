import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PATCH as adminUser } from "@/app/api/admin/users/[id]/route";
import { POST as adminSync } from "@/app/api/admin/subscriptions/[id]/sync/route";
import { POST as cancel } from "@/app/api/billing/cancel/route";
import { POST as confirm } from "@/app/api/billing/confirm/route";
import { POST as subscribe } from "@/app/api/billing/subscribe/route";
import { POST as sync } from "@/app/api/billing/sync/route";
import { DELETE as removeAsset, GET as getAsset, PUT as putAsset } from "@/app/api/business/assets/[kind]/route";
import { PUT as saveBusiness } from "@/app/api/business/route";
import { POST as contact } from "@/app/api/contact/route";
import { GET as pdf } from "@/app/api/invoices/[id]/pdf/route";
import { DELETE as remove, GET as read, PUT as update } from "@/app/api/invoices/[id]/route";
import { PATCH as status } from "@/app/api/invoices/[id]/status/route";
import { GET as list, POST as create } from "@/app/api/invoices/route";
import { POST as toolDocument } from "@/app/api/tools/document/route";
import { POST as webhook } from "@/app/api/webhooks/razorpay/route";
import { todayInIndia } from "@/lib/dates";
import { getDb } from "@/lib/db";
let db: Awaited<ReturnType<typeof getDb>>;
beforeAll(async () => { db = await getDb(); });
import { resetEnvCache } from "@/lib/env";
import { readRange } from "@/lib/ranges";
import { getAdminInsights } from "@/modules/admin/insights";
import { getAdminStats, listPayments, listSubscriptions, listUsers } from "@/modules/admin/service";
import { outbox, register, TestClient } from "../setup/client";
import { FakeRazorpay } from "../setup/fake-razorpay";
import { gstinFor, invoiceBody, item, makePremium, makeUser } from "../setup/fixtures";
import { readPdf } from "../setup/pdf";

const key = () => ({ "idempotency-key": crypto.randomUUID() });
const userId = async (email: string) => (await db.user.findUniqueOrThrow({ where: { email } })).id;
const business = { name: "Rao Traders", stateCode: "27", gstin: gstinFor("27"), invoicePrefix: "RT-" };
const png = () => sharp({ create: { width: 1600, height: 200, channels: 3, background: "#225588" } }).png().toBuffer();

let fake: FakeRazorpay;
beforeAll(async () => {
  fake = new FakeRazorpay();
  process.env.RAZORPAY_API_BASE = await fake.start();
  resetEnvCache();
});
afterAll(() => fake.stop());

describe("invoices", () => {
  let client: TestClient;
  beforeEach(async () => { client = await register("a@pakka.test"); });

  it("goes through create, read, edit, status, PDF and delete", async () => {
    const created = await client.call(create, { body: invoiceBody(), headers: key() });
    expect(created.status).toBe(201);
    const params = { id: created.json.id };
    expect((await client.call(read, { params })).json.invoice.number).toBe("INV-0001");
    expect((await client.call(update, { method: "PUT", params, body: invoiceBody({ notes: "Thanks" }) })).status).toBe(200);
    expect((await client.call(status, { method: "PATCH", params, body: { status: "PAID" } })).status).toBe(200);
    const file = await client.call(pdf, { params, path: "/api?inline=1" });
    expect(file.response.headers.get("content-type")).toBe("application/pdf");
    expect(file.response.headers.get("content-disposition")).toBe('inline; filename="invoice-INV-0001.pdf"');
    expect((await readPdf(new Uint8Array(await file.response.arrayBuffer()))).text).toContain("Paid");
    expect((await client.call(remove, { method: "DELETE", params })).status).toBe(200);
    expect((await client.call(read, { params })).status).toBe(404);
  });
  it("returns the first invoice when a request is repeated", async () => {
    const headers = key();
    const first = await client.call(create, { body: invoiceBody(), headers });
    const again = await client.call(create, { body: invoiceBody(), headers });
    expect([again.status, again.json.id]).toEqual([200, first.json.id]);
  });
  it("needs an idempotency key", async () => {
    expect((await client.call(create, { body: invoiceBody() })).json.error.code).toBe("IDEMPOTENCY_KEY");
  });
  it("answers 409 for a duplicate number and 403 for the sixth invoice", async () => {
    for (let n = 1; n <= 5; n++) expect((await client.call(create, { body: invoiceBody({ number: `A${n}` }), headers: key() })).status).toBe(201);
    const sixth = await client.call(create, { body: invoiceBody({ number: "A6" }), headers: key() });
    expect([sixth.status, sixth.json.error.code]).toEqual([403, "QUOTA_EXCEEDED"]);
    await makePremium(await userId("a@pakka.test"));
    const duplicate = await client.call(create, { body: invoiceBody({ number: "A1" }), headers: key() });
    expect([duplicate.status, duplicate.json.error.fields]).toEqual([409, { number: "Already used in this financial year" }]);
  });
  it("names every invalid field", async () => {
    const result = await client.call(create, { headers: key(), body: invoiceBody({ customer: { name: "" }, items: [item({ quantity: "-1", unitPrice: "abc" })] }) });
    expect(result.status).toBe(422);
    expect(Object.keys(result.json.error.fields).sort()).toEqual(["customer.name", "items.0.quantity", "items.0.unitPrice"]);
  });
  it("rejects malformed and oversized bodies", async () => {
    expect((await client.call(create, { raw: "{oops", headers: key() })).status).toBe(400);
    expect((await client.call(create, { raw: `{"notes":"${"x".repeat(300_000)}"}`, headers: key() })).status).toBe(413);
  });
  it("ignores bad filters instead of failing", async () => {
    expect((await client.call(list, { path: "/api/invoices?status=NOPE&page=-4&from=yesterday" })).json).toMatchObject({ total: 0, page: 1 });
  });
});

describe("business profile", () => {
  it("saves the profile and keeps the brand colour for Premium", async () => {
    const client = await register("a@pakka.test");
    expect((await client.call(saveBusiness, { method: "PUT", body: business })).status).toBe(200);
    const colour = { ...business, brandColor: "#aa3300" };
    expect((await client.call(saveBusiness, { method: "PUT", body: colour })).json.error.code).toBe("PREMIUM_REQUIRED");
    await makePremium(await userId("a@pakka.test"));
    expect((await client.call(saveBusiness, { method: "PUT", body: colour })).status).toBe(200);
  });
  it("re-encodes uploads to a small PNG", async () => {
    const client = await register("a@pakka.test");
    const params = { kind: "signature" };
    expect((await client.call(putAsset, { method: "PUT", params, raw: new Uint8Array(await png()) })).status).toBe(200);
    const stored = await client.call(getAsset, { params });
    const meta = await sharp(Buffer.from(await stored.response.arrayBuffer())).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["png", 800, 100]);
    await client.call(removeAsset, { method: "DELETE", params });
    expect((await client.call(getAsset, { params })).status).toBe(404);
  });
});

describe("billing", () => {
  it("goes from checkout to Premium to cancelled", async () => {
    const client = await register("a@pakka.test");
    const started = await client.call(subscribe, { method: "POST" });
    expect(started.json).toMatchObject({ keyId: "rzp_test_key", email: "a@pakka.test" });
    expect(JSON.stringify(started.json)).not.toContain("rzp_test_secret");
    const { payment, signature } = fake.charge(started.json.subscriptionId);
    const paid = await client.call(confirm, { body: { razorpay_payment_id: payment.id, razorpay_signature: signature } });
    expect(paid.json).toEqual({ active: true });
    expect((await client.call(cancel, { method: "POST" })).json.paidUntil).toBeTruthy();
    expect((await client.call(sync, { method: "POST" })).json).toEqual({ active: true });
  });
  it("accepts a signed webhook and rejects a bad one", async () => {
    const client = await register("a@pakka.test");
    const { json } = await client.call(subscribe, { method: "POST" });
    const event = fake.webhook("subscription.charged", fake.charge(json.subscriptionId));
    const razorpay = new TestClient();
    const post = (headers: Record<string, string | null>) => razorpay.call(webhook, { raw: event.raw, headers: { origin: null, ...event.headers, ...headers } });
    expect((await post({ "x-razorpay-signature": "0".repeat(64) })).status).toBe(401);
    expect((await post({})).json).toEqual({ outcome: "processed" });
    expect((await post({})).json).toEqual({ outcome: "duplicate" });
  });
  it("goes back to Free after a full refund, and keeps the invoices", async () => {
    const client = await register("a@pakka.test");
    const { json } = await client.call(subscribe, { method: "POST" });
    const { payment, signature } = fake.charge(json.subscriptionId);
    await client.call(confirm, { body: { razorpay_payment_id: payment.id, razorpay_signature: signature } });
    const made = await client.call(create, { body: invoiceBody(), headers: key() });
    const event = fake.webhook("refund.processed", fake.refund(payment.id));
    const refunded = await new TestClient().call(webhook, { raw: event.raw, headers: { origin: null, ...event.headers } });
    expect([refunded.status, refunded.json]).toEqual([200, { outcome: "processed" }]);
    expect((await client.call(sync, { method: "POST" })).json).toEqual({ active: false });
    expect((await client.call(cancel, { method: "POST" })).status).toBe(404);
    expect((await client.call(read, { params: { id: made.json.id } })).status).toBe(200);
    const file = await client.call(pdf, { params: { id: made.json.id } });
    expect((await readPdf(new Uint8Array(await file.response.arrayBuffer()))).text).toContain("Made with PakkaBill Free");
  });
});

describe("document tools and contact", () => {
  const { dueDate: _d, status: _s, templateKey: _t, ...quotation } = invoiceBody();
  it("makes a quotation PDF without an account", async () => {
    const result = await new TestClient().call(toolDocument, { body: { kind: "QUOTATION", data: quotation } });
    expect(result.status).toBe(200);
    expect(result.response.headers.get("content-disposition")).toContain('filename="quotation-INV-0001.pdf"');
  });
  it("reports invalid fields", async () => {
    const result = await new TestClient().call(toolDocument, { body: { kind: "QUOTATION", data: { ...quotation, items: [] } } });
    expect(result.json.error.fields).toHaveProperty(["data.items"]);
  });
  it("sends contact messages with a reply-to address, and limits them", async () => {
    const client = new TestClient();
    const body = { name: "Visitor\r\nBcc: x@evil.test", email: "visitor@pakka.test", message: "Hello <b>there</b>, a question." };
    expect((await client.call(contact, { body: { ...body, name: "Visitor" } })).status).toBe(200);
    expect(outbox[0]).toMatchObject({ to: "support@pakka.test", replyTo: "visitor@pakka.test" });
    expect(outbox[0]!.html).not.toContain("<b>there</b>");
    // A line break in the name could add a header to the email, so it is refused.
    expect((await client.call(contact, { body })).status).toBe(422);
    expect(outbox).toHaveLength(1);
    for (let i = 0; i < 3; i++) await client.call(contact, { body: { ...body, name: "V" } });
    expect((await client.call(contact, { body: { ...body, name: "V" } })).status).toBe(429);
  });
  it("does not thank a visitor for a message that has no inbox to go to", async () => {
    const address = process.env.SUPPORT_EMAIL;
    process.env.SUPPORT_EMAIL = "";
    resetEnvCache();
    try {
      const result = await new TestClient().call(contact, { body: { name: "Visitor", email: "visitor@pakka.test", message: "Hello there, a question." } });
      expect([result.status, result.json.error.code]).toEqual([503, "CONTACT_NOT_CONFIGURED"]);
      expect(outbox).toHaveLength(0);
    } finally {
      process.env.SUPPORT_EMAIL = address;
      resetEnvCache();
    }
  });
  it("keeps no visitor's network address in the rate-limit table", async () => {
    await new TestClient("203.0.113.99").call(contact, { body: { name: "Visitor", email: "visitor@pakka.test", message: "Hello there, a question." } });
    const keys = (await db.rateLimit.findMany()).map((row) => row.key);
    expect(keys.some((key) => key.startsWith("contact-ip:"))).toBe(true);
    expect(keys.join()).not.toContain("203.0.113");
  });
});

describe("admin", () => {
  it("reports real counts and revenue", async () => {
    const [free, paying, ending] = [await makeUser(), await makeUser(), await makeUser()];
    const subscription = await makePremium(paying.id);
    await makePremium(ending.id, undefined, { cancelAtPeriodEnd: true });
    // Signed up at an earlier price, which is what their renewals bring in.
    await makePremium((await makeUser()).id, undefined, { amountPaise: 19_900 });
    await db.payment.createMany({ data: [
      { userId: paying.id, subscriptionId: subscription.id, providerPaymentId: "pay_1", amountPaise: 24900, currency: "INR", status: "CAPTURED", paidAt: new Date() },
      { userId: free.id, providerPaymentId: "pay_2", amountPaise: 24900, currency: "INR", status: "FAILED" },
    ] });
    expect(await getAdminStats()).toMatchObject({ users: 4, premium: 3, free: 1, renewing: 2, ending: 1, mrrPaise: 44_800n, capturedPaise: 24_900n, failed: 1 });
    const period = await getAdminInsights(readRange({ range: "month" }, todayInIndia()));
    expect(period).toMatchObject({ joined: 4, joinedAndPaid: 3, everPaid: 3, joinedBefore: 0, revenue: 24_900n, revenueBefore: 0n, captured: 1, failed: 1 });
    expect(period.series.at(-1)).toMatchObject({ key: todayInIndia(), users: 4, revenue: 24_900n });
    expect((await listUsers({ plan: "premium" })).total).toBe(3);
    expect((await listUsers({ search: free.email })).users[0]).toMatchObject({ id: free.id, premium: false });
    expect((await listPayments({ status: "FAILED" })).total).toBe(1);
    expect((await listSubscriptions({ status: "ACTIVE" })).total).toBe(3);
  });
  it("suspends an account at once, reactivates it, and records both", async () => {
    const admin = await register("admin@pakka.test");
    await db.user.updateMany({ data: { role: "ADMIN" } });
    const target = await register("user@pakka.test");
    const params = { id: await userId("user@pakka.test") };
    expect((await admin.call(adminUser, { method: "PATCH", params, body: { action: "suspend" } })).status).toBe(200);
    expect((await target.call(list)).status).toBe(401);
    expect((await admin.call(adminUser, { method: "PATCH", params, body: { action: "reactivate" } })).status).toBe(200);
    expect(await db.auditLog.findMany({ orderBy: { createdAt: "asc" }, select: { action: true } })).toEqual([{ action: "admin.user.suspend" }, { action: "admin.user.reactivate" }]);
  });
  it("stops admins from changing their own account", async () => {
    const admin = await register("admin@pakka.test");
    await db.user.updateMany({ data: { role: "ADMIN" } });
    const result = await admin.call(adminUser, { method: "PATCH", params: { id: await userId("admin@pakka.test") }, body: { action: "set_role", role: "USER" } });
    expect(result.json.error.code).toBe("OWN_ACCOUNT");
  });
  it("syncs a subscription on request", async () => {
    const buyer = await register("buyer@pakka.test");
    const { json } = await buyer.call(subscribe, { method: "POST" });
    fake.charge(json.subscriptionId);
    const admin = await register("admin@pakka.test");
    await db.user.update({ where: { email: "admin@pakka.test" }, data: { role: "ADMIN" } });
    const { id } = await db.subscription.findFirstOrThrow();
    expect((await admin.call(adminSync, { method: "POST", params: { id } })).status).toBe(200);
    expect(await db.subscription.findFirst()).toMatchObject({ status: "ACTIVE" });
  });
});
