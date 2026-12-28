import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET as googleCallback } from "@/app/api/auth/google/callback/route";
import { GET as googleStart } from "@/app/api/auth/google/route";
import { POST as changePassword } from "@/app/api/account/password/route";
import { DELETE as disconnectGoogle } from "@/app/api/account/google/route";
import { DELETE as signOutOthers } from "@/app/api/account/sessions/route";
import { POST as forgot } from "@/app/api/auth/forgot/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as reset } from "@/app/api/auth/reset/route";
import { PUT as saveBusiness } from "@/app/api/business/route";
import { DELETE as remove, GET as read, PUT as update } from "@/app/api/invoices/[id]/route";
import { PATCH as setStatus } from "@/app/api/invoices/[id]/status/route";
import { GET as list, POST as create } from "@/app/api/invoices/route";
import { POST as toolDocument } from "@/app/api/tools/document/route";
import { getDb } from "@/lib/db";
let db: Awaited<ReturnType<typeof getDb>>;
beforeAll(async () => { db = await getDb(); });
import { resetEnvCache } from "@/lib/env";
import { parseDecimal } from "@/lib/money";
import { applyUserAction } from "@/modules/admin/service";
import { createInvoice, listInvoices, updateInvoice } from "@/modules/invoice/service";
import { getEntitlements } from "@/modules/subscription/entitlements";
import { beginSubscription, confirmCheckout } from "@/modules/subscription/service";
import { latestCode, PASSWORD, register, TestClient } from "../setup/client";
import { FakeRazorpay } from "../setup/fake-razorpay";
import { gstinFor, invoiceBody, invoiceInput, item, makePremium, makeUser } from "../setup/fixtures";

/** One test per finding in docs/security/vulnerability-register.md. Each failed before its fix. */

const google = vi.hoisted(() => ({ claims: {} as Record<string, unknown> }));
vi.mock("google-auth-library", async (original) => ({
  ...(await original<object>()),
  OAuth2Client: class {
    generateAuthUrl(options: Record<string, string>) { return `https://accounts.google.test/auth?${new URLSearchParams(options)}`; }
    async getToken() { return { tokens: { id_token: "signed" } }; }
    async verifyIdToken() { return { getPayload: () => google.claims }; }
  },
}));

let fake: FakeRazorpay;
beforeAll(async () => {
  fake = new FakeRazorpay();
  process.env.RAZORPAY_API_BASE = await fake.start();
  resetEnvCache();
});
afterAll(() => fake.stop());

const OWNER = "owner@pakka.test";
const NEW_PASSWORD = "a different long one";
const key = (value: string = crypto.randomUUID()) => ({ "idempotency-key": value });
const signIn = (client: TestClient, password = PASSWORD, email = OWNER) => client.call(login, { body: { email, password } });
const signedIn = async (client: TestClient) => (await client.call(list)).status === 200;
const copyOf = (client: TestClient) => { const copy = new TestClient("198.51.100.66"); client.cookies.forEach((value, name) => copy.cookies.set(name, value)); return copy; };
const seconds = () => Math.floor(Date.now() / 1000);

async function resetPassword(client: TestClient, password = NEW_PASSWORD, email = OWNER) {
  await client.call(forgot, { body: { email } });
  await vi.waitFor(() => latestCode(email));
  return client.call(reset, { body: { code: latestCode(email), password } });
}

async function continueWithGoogle(client: TestClient, claims: Record<string, unknown>, query = "") {
  const started = await client.call(googleStart, { path: `/api/auth/google${query}` });
  const url = new URL(started.response.headers.get("location")!, "http://localhost:3000");
  google.claims = { email_verified: true, name: "G", nonce: url.searchParams.get("nonce"), ...claims };
  if (!url.searchParams.has("state")) return url.pathname + url.search;
  const back = await client.call(googleCallback, { path: `/api/auth/google/callback?code=abc&state=${url.searchParams.get("state")}` });
  return back.response.headers.get("location")!.replace("http://localhost:3000", "");
}

describe("PB-01: long numbers cannot stall the server", () => {
  const zeros = "0".repeat(40_000);
  const took = async (work: () => unknown) => { const start = performance.now(); await work(); return performance.now() - start; };
  it("refuses an over-long number at once", async () => {
    expect(await took(() => expect(parseDecimal(`0.${zeros}1`, 2)).toBeNull())).toBeLessThan(50);
    expect(parseDecimal(`${zeros}1.5`, 2)).toBeNull();
  });
  it("answers the public document endpoint quickly", async () => {
    let status = 0;
    const time = await took(async () => { status = (await new TestClient().call(toolDocument, { body: { kind: "RECEIPT", data: { amount: `0.${zeros}1` } } })).status; });
    expect([status, time < 500]).toEqual([422, true]);
  });
});

describe("PB-02: an old payment cannot buy a new period", () => {
  it("ignores a replayed checkout confirmation after the cycle moved on unpaid", async () => {
    const user = await makeUser();
    const { subscriptionId } = await beginSubscription(user.id);
    const { payment, signature } = fake.charge(subscriptionId);
    await confirmCheckout(user.id, { paymentId: payment.id, signature });
    const { paidUntil } = await getEntitlements(db, user.id);
    expect(paidUntil).toBeInstanceOf(Date);
    Object.assign(fake.subscriptions.get(subscriptionId)!, { status: "pending", current_end: seconds() + 60 * 86_400 });
    await confirmCheckout(user.id, { paymentId: payment.id, signature });
    expect((await getEntitlements(db, user.id)).paidUntil).toEqual(paidUntil);
  });
  it("ignores a payment whose invoice belongs to another subscription", async () => {
    const [buyer, other] = [await makeUser(), await makeUser()];
    const { subscriptionId } = await beginSubscription(buyer.id);
    const { subscriptionId: otherId } = await beginSubscription(other.id);
    const { payment, invoice } = fake.charge(otherId);
    expect(invoice.subscription_id).toBe(otherId);
    expect(await confirmCheckout(buyer.id, { paymentId: payment.id, signature: fake.checkoutSignature(payment.id, subscriptionId) })).toEqual({ active: false });
  });
});

describe("PB-03: a stranger cannot lock an owner out", () => {
  it("lets a known browser log in while others guess", async () => {
    const owner = await register(OWNER);
    for (let n = 1; n <= 4; n++) await Promise.all(Array.from({ length: 8 }, () => signIn(new TestClient(`198.51.100.${n}`), "wrong password")));
    expect((await signIn(new TestClient("198.51.100.9"))).status).toBe(429);
    owner.cookies.delete("pb_session");
    expect((await signIn(owner)).status).toBe(200);
  });
  it("still limits guesses from a known browser", async () => {
    const owner = await register(OWNER);
    const results = await Promise.all(Array.from({ length: 15 }, () => signIn(owner, "wrong password")));
    expect(results.filter((r) => r.status === 401)).toHaveLength(8);
  });
  it("does not accept a known-browser cookie for another account", async () => {
    const mine = await register("mine@pakka.test");
    await register(OWNER, new TestClient("203.0.113.44"));
    for (let n = 1; n <= 4; n++) await Promise.all(Array.from({ length: 8 }, () => signIn(new TestClient(`198.51.100.${n}`), "wrong password")));
    expect((await signIn(mine)).status).toBe(429);
  });
  it("keeps reset codes for a known browser apart from everyone else's", async () => {
    const owner = await register(OWNER);
    const stranger = new TestClient("198.51.100.5");
    for (let i = 0; i < 7; i++) await stranger.call(forgot, { body: { email: OWNER } });
    expect((await stranger.call(forgot, { body: { email: OWNER } })).status).toBe(429);
    expect((await owner.call(forgot, { body: { email: OWNER } })).status).toBe(202);
  });
});

describe("PB-04: network limits cannot be stepped around", () => {
  it("counts one IPv6 network as one address", async () => {
    await register(OWNER);
    const statuses = [];
    for (let i = 1; i <= 9; i++) statuses.push((await signIn(new TestClient(`2001:db8:1:1::${i}`), "wrong password")).status);
    expect(statuses.at(-1)).toBe(429);
  });
  it("counts an IPv4 address written as IPv6 as the same address", async () => {
    await register(OWNER);
    for (let i = 0; i < 8; i++) await signIn(new TestClient("198.51.100.20"), "wrong password");
    expect((await signIn(new TestClient("::ffff:198.51.100.20"), "wrong password")).status).toBe(429);
  });
  it("does not believe a forwarded address when no proxy is trusted", async () => {
    process.env.TRUST_PROXY_HOPS = "0";
    resetEnvCache();
    try {
      await register(OWNER);
      const statuses = [];
      for (let i = 1; i <= 9; i++) statuses.push((await signIn(new TestClient(`198.51.100.${i}`), "wrong password")).status);
      expect(statuses.at(-1)).toBe(429);
    } finally {
      delete process.env.TRUST_PROXY_HOPS;
      resetEnvCache();
    }
  });
});

describe("PB-05: a stolen session cannot be made permanent", () => {
  const evil = { sub: "evil", email: "evil@gmail.com" };
  const age = (minutes: number) => db.session.updateMany({ data: { createdAt: new Date(Date.now() - minutes * 60_000) } });
  it("needs a recent login to connect Google", async () => {
    const thief = copyOf(await register(OWNER));
    await age(60);
    expect(await continueWithGoogle(thief, evil, "?link=1")).toBe("/dashboard/settings?error=LOGIN_AGAIN");
    expect(await db.account.count()).toBe(0);
  });
  it("needs a recent login to set a first password", async () => {
    const client = new TestClient();
    await continueWithGoogle(client, { sub: "g-1", email: "asha@gmail.com" });
    await age(60);
    expect((await client.call(changePassword, { body: { newPassword: NEW_PASSWORD } })).json.error.code).toBe("LOGIN_AGAIN");
  });
  it("tells the owner by email and lets them disconnect it", async () => {
    const owner = await register(OWNER);
    await continueWithGoogle(owner, evil, "?link=1");
    const { outbox } = await import("../setup/mail");
    await vi.waitFor(() => expect(outbox.at(-1)).toMatchObject({ to: OWNER, subject: expect.stringContaining("Google") }));
    const { DELETE: disconnect } = await import("@/app/api/account/google/route");
    expect((await owner.call(disconnect, { method: "DELETE" })).status).toBe(200);
    expect(await db.account.count()).toBe(0);
  });
  it("will not disconnect the only way in", async () => {
    const client = new TestClient();
    await continueWithGoogle(client, { sub: "g-1", email: "asha@gmail.com" });
    const { DELETE: disconnect } = await import("@/app/api/account/google/route");
    expect((await client.call(disconnect, { method: "DELETE" })).status).toBe(409);
  });
});

describe("PB-06: a copied session ends with the password", () => {
  it("replaces the current session when the password changes", async () => {
    const owner = await register(OWNER);
    const thief = copyOf(owner);
    expect((await owner.call(changePassword, { body: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD } })).status).toBe(200);
    expect([await signedIn(owner), await signedIn(thief)]).toEqual([true, false]);
  });
  it("replaces the current session when other devices are signed out", async () => {
    const owner = await register(OWNER);
    const thief = copyOf(owner);
    await owner.call(signOutOthers, { method: "DELETE" });
    expect([await signedIn(owner), await signedIn(thief)]).toEqual([true, false]);
  });
});

describe("PB-07: sessions end", () => {
  it("does not extend a session past 90 days", async () => {
    const owner = await register(OWNER);
    const day = 86_400_000;
    await db.session.updateMany({ data: { createdAt: new Date(Date.now() - 80 * day), lastSeenAt: new Date(Date.now() - 2 * day) } });
    await signedIn(owner);
    const { expiresAt } = await db.session.findFirstOrThrow();
    expect(expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(10 * day);
  });
});

describe("PB-08: suspension and resets apply to logins in progress", () => {
  it("does not finish a reset for an account suspended meanwhile", async () => {
    await register(OWNER);
    const client = new TestClient("203.0.113.70");
    await client.call(forgot, { body: { email: OWNER } });
    await vi.waitFor(() => latestCode(OWNER));
    const before = await db.user.update({ where: { email: OWNER }, data: { status: "SUSPENDED" } });
    await db.session.deleteMany();
    expect((await client.call(reset, { body: { code: latestCode(OWNER), password: NEW_PASSWORD } })).status).toBe(403);
    expect((await db.user.findUniqueOrThrow({ where: { email: OWNER } })).passwordHash).toBe(before.passwordHash);
    expect(await db.session.count()).toBe(0);
  });
  it("does not start a session for a password that was just replaced", async () => {
    await register(OWNER);
    const password = await import("@/modules/auth/password");
    const real = password.verifyPassword;
    let release = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    const spy = vi.spyOn(password, "verifyPassword").mockImplementationOnce(async (...args) => { const right = await real(...args); await held; return right; });
    const slow = signIn(new TestClient("203.0.113.71"));
    await vi.waitFor(() => expect(spy).toHaveBeenCalled());
    await resetPassword(new TestClient("203.0.113.72"));
    release();
    expect((await slow).status).toBe(401);
    spy.mockRestore();
  });
  it("does not start a session for an account suspended during the password check", async () => {
    await register(OWNER);
    await db.session.deleteMany();
    const password = await import("@/modules/auth/password");
    const real = password.verifyPassword;
    const spy = vi.spyOn(password, "verifyPassword").mockImplementationOnce(async (...args) => {
      const right = await real(...args);
      await db.user.update({ where: { email: OWNER }, data: { status: "SUSPENDED" } });
      return right;
    });
    expect((await signIn(new TestClient("203.0.113.76"))).status).toBeGreaterThanOrEqual(400);
    expect(await db.session.count()).toBe(0);
    spy.mockRestore();
  });
});

describe("PB-09: one admin always remains", () => {
  it("does not let two admins remove each other", async () => {
    const [a, b] = [await makeUser("a@pakka.test", "ADMIN"), await makeUser("b@pakka.test", "ADMIN")];
    const demote = { action: "set_role", role: "USER" } as const;
    const results = await Promise.allSettled([applyUserAction(a.id, b.id, demote), applyUserAction(b.id, a.id, demote)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db.user.count({ where: { role: "ADMIN" } })).toBe(1);
  });
});

describe("PB-10: security events leave a trail", () => {
  const actions = async () => (await db.auditLog.findMany({ orderBy: { createdAt: "asc" } })).map((entry) => entry.action);
  it("records password changes, resets and Google links", async () => {
    const owner = await register(OWNER);
    await owner.call(changePassword, { body: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD } });
    await continueWithGoogle(owner, { sub: "g-1", email: "x@gmail.com" }, "?link=1");
    await owner.call(disconnectGoogle, { method: "DELETE" });
    await resetPassword(new TestClient("203.0.113.73"), PASSWORD);
    const { id } = await db.user.findUniqueOrThrow({ where: { email: OWNER } });
    expect(await db.auditLog.findMany({ orderBy: { createdAt: "asc" }, select: { action: true, actorId: true, targetId: true } }))
      .toEqual(["account.password_changed", "account.google_linked", "account.google_unlinked", "account.password_reset"].map((action) => ({ action, actorId: id, targetId: id })));
  });
  it("records failed logins to an admin account, without the password", async () => {
    await register(OWNER);
    await db.user.update({ where: { email: OWNER }, data: { role: "ADMIN" } });
    await signIn(new TestClient("203.0.113.74"), "wrong password");
    // Written without holding up the reply.
    await vi.waitFor(async () => expect(await actions()).toContain("admin.login_failed"));
    expect(JSON.stringify(await db.auditLog.findMany())).not.toContain("wrong password");
  });
  it("records what happened to an issued invoice", async () => {
    const owner = await register(OWNER);
    const { id } = (await owner.call(create, { body: invoiceBody(), headers: key() })).json;
    await owner.call(update, { method: "PUT", params: { id }, body: invoiceBody({ number: "INV-0002" }) });
    await owner.call(setStatus, { method: "PATCH", params: { id }, body: { status: "PAID" } });
    await owner.call(remove, { method: "DELETE", params: { id } });
    expect(await actions()).toEqual(expect.arrayContaining(["invoice.changed", "invoice.status", "invoice.deleted"]));
  });
});

describe("PB-11: admins need long passwords", () => {
  it("asks for 14 characters on the website too", async () => {
    const owner = await register(OWNER);
    await db.user.update({ where: { email: OWNER }, data: { role: "ADMIN" } });
    expect((await owner.call(changePassword, { body: { currentPassword: PASSWORD, newPassword: "ten chars!" } })).status).toBe(422);
    expect((await resetPassword(new TestClient("203.0.113.75"), "ten chars!")).status).toBe(422);
  });
});

describe("PB-12: odd input is refused, not a server error", () => {
  it.each([
    ["an amount too large to store", { items: [item({ quantity: "9999999.999", unitPrice: "9999999999.99", discountValue: "100" })] }],
    ["a year the database cannot hold", { issueDate: "0000-01-01", dueDate: "" }],
    ["broken Unicode", { customer: { name: "\ud800" } }],
  ])("refuses %s", async (_, overrides) => {
    const owner = await register(OWNER);
    expect((await owner.call(create, { body: invoiceBody(overrides), headers: key() })).status).toBe(422);
  });
  it.each(["?from=0000-01-01", "?search=%00"])("lists invoices with %s", async (query) => {
    const owner = await register(OWNER);
    expect((await owner.call(list, { path: `/api/invoices${query}` })).status).toBe(200);
  });
  it.each([1e300, Infinity, 1.01, Number.NaN, -3])("lists page %s", async (page) => {
    const user = await makeUser();
    expect((await listInvoices(user.id, { page })).invoices).toEqual([]);
  });
});

describe("PB-13: retries and numbers", () => {
  it("gives every copy of one request the same invoice, even for the last free slot", async () => {
    const user = await makeUser();
    for (let n = 1; n <= 4; n++) await createInvoice(user.id, invoiceInput({ number: `INV-${n}` }), crypto.randomUUID());
    const request = crypto.randomUUID();
    const results = await Promise.all(Array.from({ length: 6 }, () => createInvoice(user.id, invoiceInput({ number: "INV-5" }), request)));
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
  });
  it("treats inv-1 and INV-1 as the same number", async () => {
    const user = await makeUser();
    await createInvoice(user.id, invoiceInput({ number: "INV-1" }), crypto.randomUUID());
    await expect(createInvoice(user.id, invoiceInput({ number: "inv-1" }), crypto.randomUUID())).rejects.toMatchObject({ code: "DUPLICATE_NUMBER" });
  });
});

describe("PB-14: one document cannot tie up the server", () => {
  it("limits the lines in a field", async () => {
    const tall = Array.from({ length: 100 }, () => item({ name: `a${"\n".repeat(158)}b`, description: `a${"\n".repeat(498)}b` }));
    const seller = { name: "Rao Traders", address: "Pune", stateCode: "27", gstin: gstinFor("27") };
    const data = { ...invoiceBody({ items: tall, seller }), validUntil: "" };
    const start = performance.now();
    const { status } = await new TestClient().call(toolDocument, { body: { kind: "CHALLAN", data } });
    expect([status, performance.now() - start < 2000]).toEqual([422, true]);
  }, 120_000);
});

// The findings below come from the independent review of the fixes above.

describe("PB-28: line limits leave room for real business details", () => {
  const profile = { name: "Rao Traders", address: "Shop 4, Main Road\nPune 411001", stateCode: "27", defaultTerms: "Due in 15 days\nLate fee 2%", defaultNotes: "Thank you\nGoods once sold\nare not returned" };
  it("saves an address, terms and notes of several lines", async () => {
    const owner = await register(OWNER);
    expect((await owner.call(saveBusiness, { method: "PUT", body: profile })).status).toBe(200);
    expect(await db.businessProfile.findFirstOrThrow()).toMatchObject({ address: profile.address, defaultTerms: profile.defaultTerms, defaultNotes: profile.defaultNotes });
  });
  it("still refuses a field with far more lines than a bill can hold", async () => {
    const owner = await register(OWNER);
    expect((await owner.call(saveBusiness, { method: "PUT", body: { ...profile, address: "a\n".repeat(30) + "b" } })).status).toBe(422);
  });
});

describe("PB-29: a new admin cannot keep a short password", () => {
  it("asks a promoted account for a longer one, and only once the password is right", async () => {
    const { hashPassword } = await import("@/modules/auth/password");
    await register(OWNER);
    await db.user.update({ where: { email: OWNER }, data: { role: "ADMIN", passwordHash: await hashPassword("ten chars!") } });
    await db.session.deleteMany();
    const right = await signIn(new TestClient("203.0.113.77"), "ten chars!");
    expect([right.status, right.json.error.code]).toEqual([403, "WEAK_ADMIN_PASSWORD"]);
    expect((await signIn(new TestClient("203.0.113.78"), "wrong password")).json.error.code).toBe("BAD_CREDENTIALS");
    expect(await db.session.count()).toBe(0);
    expect((await resetPassword(new TestClient("203.0.113.79"))).status).toBe(200);
    expect((await signIn(new TestClient("203.0.113.80"), NEW_PASSWORD)).status).toBe(200);
  });
});

describe("PB-30: people on one network cannot lock each other out", () => {
  it("lets a known browser log in after 50 wrong logins from the same address", async () => {
    const owner = await register(OWNER);
    for (let n = 0; n < 5; n++) await Promise.all(Array.from({ length: 11 }, (_, i) => signIn(new TestClient(owner.ip), "wrong password", `someone${n}${i}@pakka.test`)));
    expect((await signIn(new TestClient(owner.ip), PASSWORD)).status).toBe(429);
    owner.cookies.delete("pb_session");
    expect((await signIn(owner)).status).toBe(200);
  });
});

describe("PB-23: one free invoice cannot be edited into many", () => {
  it("stops at five numbers, whatever the request claims", async () => {
    const owner = await register(OWNER);
    const { id } = (await owner.call(create, { body: invoiceBody({ number: "N-1" }), headers: key() })).json;
    const rename = (number: string, extra = {}) => owner.call(update, { method: "PUT", params: { id }, body: invoiceBody({ number, ...extra }) });
    for (const n of [2, 3, 4, 5]) expect((await rename(`N-${n}`)).status).toBe(200);
    const sixth = await rename("N-6", { plan: "PREMIUM", issuedNumber: "N-6" });
    expect([sixth.status, sixth.json.error.code]).toEqual([403, "QUOTA_EXCEEDED"]);
    // The way round, through a draft.
    expect((await rename("N-6", { status: "DRAFT", issuedNumber: "N-6" })).status).toBe(200);
    expect((await owner.call(setStatus, { method: "PATCH", params: { id }, body: { status: "ISSUED" } })).status).toBe(403);
    expect((await owner.call(create, { body: invoiceBody({ number: "N-7" }), headers: key() })).status).toBe(403);
  });
});

describe("PB-33: edits cannot make two invoices with one number", () => {
  it("lets only one of two edits take a number, whatever its letters", async () => {
    const user = await makeUser();
    await makePremium(user.id); // so that the free limit is not what stops the others
    const ids = await Promise.all([1, 2, 3, 4].map(async (n) => (await createInvoice(user.id, invoiceInput({ number: `A-${n}` }), crypto.randomUUID())).id));
    await expect(updateInvoice(user.id, ids[0]!, invoiceInput({ number: "a-2" }))).rejects.toMatchObject({ code: "DUPLICATE_NUMBER" });
    const results = await Promise.allSettled(["inv-9", "INV-9", "Inv-9", "iNV-9"].map((number, i) => updateInvoice(user.id, ids[i]!, invoiceInput({ number }))));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.flatMap((result) => (result.status === "rejected" ? [result.reason.code] : []))).toEqual(Array(3).fill("DUPLICATE_NUMBER"));
  });
});

describe("PB-34: a malformed id is not found, not a server error", () => {
  it.each(["\u0000", "a\u0000b", "../secret", "x".repeat(300)])("answers 404 for %j", async (id) => {
    const owner = await register(OWNER);
    expect((await owner.call(read, { params: { id } })).status).toBe(404);
    expect((await owner.call(remove, { method: "DELETE", params: { id } })).status).toBe(404);
  });
});
