import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as googleCallback } from "@/app/api/auth/google/callback/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as begin } from "@/app/api/auth/register/route";
import { POST as verify } from "@/app/api/auth/verify/route";
import { POST as subscribe } from "@/app/api/billing/subscribe/route";
import { GET as pdf } from "@/app/api/invoices/[id]/pdf/route";
import { DELETE as remove, GET as read, PUT as update } from "@/app/api/invoices/[id]/route";
import { PATCH as status } from "@/app/api/invoices/[id]/status/route";
import { GET as list, POST as create } from "@/app/api/invoices/route";
import { getDb } from "@/lib/db";
let db: Awaited<ReturnType<typeof getDb>>;
beforeAll(async () => { db = await getDb(); });
import { resetEnvCache } from "@/lib/env";
import { resolveGoogleUser } from "@/modules/auth/google";
import { latestCode, outbox, PASSWORD, register, TestClient } from "../setup/client";
import { FakeRazorpay } from "../setup/fake-razorpay";
import { invoiceBody, makeUser } from "../setup/fixtures";

const key = () => ({ "idempotency-key": crypto.randomUUID() });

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

describe("user isolation", () => {
  it("hides another user's invoice from every endpoint", async () => {
    const { params } = await withInvoice("owner@pakka.test");
    const intruder = await register("intruder@pakka.test");
    const before = await db.invoice.findFirst({ include: { items: true } });
    const attempts = [
      intruder.call(read, { params }), intruder.call(pdf, { params }), intruder.call(update, { method: "PUT", params, body: invoiceBody({ notes: "hacked" }) }),
      intruder.call(status, { method: "PATCH", params, body: { status: "PAID" } }), intruder.call(remove, { method: "DELETE", params }),
    ];
    expect((await Promise.all(attempts)).map((r) => r.status)).toEqual([404, 404, 404, 404, 404]);
    expect((await intruder.call(list)).json.total).toBe(0);
    expect(await db.invoice.findFirst({ include: { items: true } })).toEqual(before);
  });
  it("answers the same for someone else's id and an id that does not exist", async () => {
    const { params } = await withInvoice("owner@pakka.test");
    const intruder = await register("intruder@pakka.test");
    expect((await intruder.call(read, { params })).json).toEqual((await intruder.call(read, { params: { id: "missing" } })).json);
  });
  it("refuses everything without a session", async () => {
    const anonymous = new TestClient();
    const params = { id: "x" };
    const results = await Promise.all([
      anonymous.call(list), anonymous.call(read, { params }), anonymous.call(pdf, { params }), anonymous.call(create, { body: invoiceBody(), headers: key() }), anonymous.call(subscribe, { method: "POST" }),
    ]);
    expect(results.map((r) => r.status)).toEqual([401, 401, 401, 401, 401]);
  });
  it("rejects invented session tokens", async () => {
    const client = new TestClient();
    client.cookies.set("pb_session", "A".repeat(43));
    expect((await client.call(list)).status).toBe(401);
  });
});

describe("cross-site requests", () => {
  it.each([
    [{ origin: "https://evil.test" }], [{ origin: null }], [{ origin: "null" }], [{ origin: "http://localhost:3000.evil.test" }], [{ "sec-fetch-site": "cross-site" }], [{ "sec-fetch-site": "same-site" }],
  ])("blocks a state change with %j", async (headers) => {
    const client = await register("a@pakka.test");
    const result = await client.call(create, { body: invoiceBody(), headers: { ...key(), ...headers } as Record<string, string | null> });
    expect([result.status, result.json.error.code]).toEqual([403, "BAD_ORIGIN"]);
  });
});

describe("one-time codes", () => {
  const start = (client: TestClient, email = "a@pakka.test", password = PASSWORD) => client.call(begin, { body: { name: "A", email, password } });
  const wrongCode = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");

  it("locks after five wrong guesses, even for the right code", async () => {
    const client = new TestClient();
    await start(client);
    const code = latestCode("a@pakka.test");
    for (let i = 0; i < 5; i++) expect((await client.call(verify, { body: { code: wrongCode(code) } })).status).toBe(422);
    expect((await client.call(verify, { body: { code } })).json.error.code).toBe("OTP_LOCKED");
    expect(await db.user.count()).toBe(0);
  });
  it("checks at most five of 30 parallel guesses", async () => {
    const client = new TestClient();
    await start(client);
    const wrong = wrongCode(latestCode("a@pakka.test"));
    const results = await Promise.all(Array.from({ length: 30 }, () => client.call(verify, { body: { code: wrong } })));
    expect(results.filter((r) => r.json.error.code === "OTP_INVALID")).toHaveLength(5);
  });
  it("accepts a code once when it is submitted in parallel", async () => {
    const client = new TestClient();
    await start(client);
    const code = latestCode("a@pakka.test");
    const results = await Promise.all([1, 2, 3, 4].map(() => client.call(verify, { body: { code } })));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(await db.user.count()).toBe(1);
  });
  it("only works in the browser that asked for it", async () => {
    // An attacker signs up with the victim's address. The victim's own flow must not confirm the attacker's password.
    const [attacker, victim] = [new TestClient("198.51.100.1"), new TestClient("198.51.100.2")];
    await start(victim);
    const victimCode = latestCode("a@pakka.test");
    await start(attacker, "a@pakka.test", "attacker password");
    const attackerCode = latestCode("a@pakka.test");
    if (attackerCode !== victimCode) expect((await victim.call(verify, { body: { code: attackerCode } })).status).toBe(422);
    expect((await victim.call(verify, { body: { code: victimCode } })).status).toBe(200);
    expect((await attacker.call(verify, { body: { code: attackerCode } })).json.error.code).toBe("ACCOUNT_EXISTS");
    expect((await attacker.call(login, { body: { email: "a@pakka.test", password: "attacker password" } })).status).toBe(401);
  });
  it("does not reveal that an address is registered", async () => {
    await register("a@pakka.test");
    outbox.length = 0;
    const [known, fresh] = [await start(new TestClient()), await start(new TestClient(), "b@pakka.test")];
    expect([known.status, known.json]).toEqual([fresh.status, fresh.json]);
    expect(outbox[0]!.text).not.toMatch(/\b\d{6}\b/);
    expect(await db.user.count()).toBe(1);
  });
  it("limits how many codes one address can be sent", async () => {
    const statuses = [];
    for (let i = 0; i < 8; i++) statuses.push((await start(new TestClient(`198.51.100.${i}`))).status);
    expect(statuses.slice(0, 6)).toEqual(Array(6).fill(202));
    expect(statuses.slice(6)).toEqual([429, 429]);
  });
});

describe("password guessing", () => {
  it("is limited per address and network, and the limit cannot be raced", async () => {
    await register("a@pakka.test");
    const attacker = new TestClient("198.51.100.7");
    const results = await Promise.all(Array.from({ length: 15 }, () => attacker.call(login, { body: { email: "a@pakka.test", password: "wrong password" } })));
    expect(results.filter((r) => r.status === 401)).toHaveLength(8);
    expect(results.filter((r) => r.status === 429)).toHaveLength(7);
    // The owner, on another network, still gets in.
    expect((await new TestClient("203.0.113.99").call(login, { body: { email: "a@pakka.test", password: PASSWORD } })).status).toBe(200);
  });
  it("cannot be dodged by adding fake addresses to X-Forwarded-For", async () => {
    await register("a@pakka.test");
    let last = 0;
    for (let i = 0; i < 9; i++) last = (await new TestClient(`10.0.0.${i}, 198.51.100.8`).call(login, { body: { email: "a@pakka.test", password: "wrong password" } })).status;
    expect(last).toBe(429);
  });
  it("issues a new session token at every sign-in", async () => {
    await register("a@pakka.test");
    const client = new TestClient();
    client.cookies.set("pb_session", "chosen-by-attacker");
    await client.call(login, { body: { email: "a@pakka.test", password: PASSWORD } });
    expect(client.cookies.get("pb_session")).not.toBe("chosen-by-attacker");
  });
});

describe("Google identity", () => {
  it("refuses an address Google has not verified", async () => {
    await expect(resolveGoogleUser({ sub: "1", email: "a@gmail.com", emailVerified: false, name: "A" })).rejects.toMatchObject({ code: "GOOGLE_UNVERIFIED" });
    expect(await db.user.count()).toBe(0);
  });
  it("refuses a Google account that belongs to someone else", async () => {
    const { userId } = await resolveGoogleUser({ sub: "1", email: "a@gmail.com", emailVerified: true, name: "A" });
    const other = await makeUser();
    await expect(resolveGoogleUser({ sub: "1", email: "a@gmail.com", emailVerified: true, name: "A" }, other.id)).rejects.toMatchObject({ code: "GOOGLE_IN_USE" });
    expect((await db.account.findFirst())?.userId).toBe(userId);
  });
  it("refuses a callback without the browser's own attempt", async () => {
    const result = await new TestClient().call(googleCallback, { path: "/api/auth/google/callback?code=abc&state=xyz" });
    expect(result.response.headers.get("location")).toBe("http://localhost:3000/login?error=BAD_STATE");
  });
  it("keeps suspended users out", async () => {
    const user = await makeUser("a@gmail.com");
    await db.user.update({ where: { id: user.id }, data: { status: "SUSPENDED" } });
    await expect(resolveGoogleUser({ sub: "1", email: "a@gmail.com", emailVerified: true, name: "A" })).rejects.toMatchObject({ code: "SUSPENDED" });
  });
});
