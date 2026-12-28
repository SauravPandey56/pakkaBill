import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as googleCallback } from "@/app/api/auth/google/callback/route";
import { GET as googleStart } from "@/app/api/auth/google/route";
import { POST as forgot } from "@/app/api/auth/forgot/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { POST as begin } from "@/app/api/auth/register/route";
import { POST as resend } from "@/app/api/auth/resend/route";
import { POST as reset } from "@/app/api/auth/reset/route";
import { POST as verify } from "@/app/api/auth/verify/route";
import { PATCH as updateAccount } from "@/app/api/account/route";
import { POST as changePassword } from "@/app/api/account/password/route";
import { DELETE as signOutOthers } from "@/app/api/account/sessions/route";
import { GET as invoices } from "@/app/api/invoices/route";
import { getDb } from "@/lib/db";
let db: Awaited<ReturnType<typeof getDb>>;
beforeAll(async () => { db = await getDb(); });
import { latestCode, outbox, PASSWORD, register, TestClient } from "../setup/client";

const google = vi.hoisted(() => ({ claims: {} as Record<string, unknown> }));
vi.mock("google-auth-library", () => ({
  CodeChallengeMethod: { S256: "S256" },
  OAuth2Client: class {
    generateAuthUrl(options: Record<string, string>) {
      return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams(options)}`;
    }
    async getToken() { return { tokens: { id_token: "signed" } }; }
    async verifyIdToken() { return { getPayload: () => google.claims }; }
  },
}));

const EMAIL = "asha@pakka.test";
const signedIn = async (client: TestClient) => (await client.call(invoices)).status === 200;
const start = (client: TestClient, email = EMAIL) => client.call(begin, { body: { name: "Asha", email, password: PASSWORD } });

describe("sign-up with a code", () => {
  it("creates the account only after the code is confirmed", async () => {
    const client = new TestClient();
    expect((await start(client, "Asha@Pakka.TEST")).status).toBe(202);
    expect(await db.user.count()).toBe(0);
    const code = latestCode(EMAIL);
    const stored = await db.authChallenge.findFirstOrThrow();
    expect(JSON.stringify(stored)).not.toContain(code);
    expect(stored.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.pendingPasswordHash).toMatch(/^scrypt\$/);
    expect((await client.call(verify, { body: { code } })).status).toBe(200);
    expect(await db.user.findFirst()).toMatchObject({ email: EMAIL, name: "Asha", role: "USER" });
    expect(await signedIn(client)).toBe(true);
  });
  it("rejects a wrong code and an expired code", async () => {
    const client = new TestClient();
    await start(client);
    const code = latestCode(EMAIL);
    const wrong = code === "000000" ? "111111" : "000000";
    expect((await client.call(verify, { body: { code: wrong } })).json.error.code).toBe("OTP_INVALID");
    await db.authChallenge.updateMany({ data: { codeExpiresAt: new Date(Date.now() - 1000) } });
    expect((await client.call(verify, { body: { code } })).json.error.code).toBe("OTP_EXPIRED");
    expect(await db.user.count()).toBe(0);
  });
  it("sets codes to expire after five minutes", async () => {
    await start(new TestClient());
    const { codeExpiresAt, createdAt } = await db.authChallenge.findFirstOrThrow();
    expect(Math.abs(codeExpiresAt.getTime() - createdAt.getTime() - 300_000)).toBeLessThan(5_000);
  });
  it("makes the user wait before a resend, then replaces the old code", async () => {
    const client = new TestClient();
    await start(client);
    const first = latestCode(EMAIL);
    const early = await client.call(resend, { body: { purpose: "REGISTER" } });
    expect([early.status, early.json.error.code]).toEqual([429, "RESEND_COOLDOWN"]);
    expect(Number(early.response.headers.get("retry-after"))).toBeGreaterThan(0);
    await db.authChallenge.updateMany({ data: { lastSentAt: new Date(Date.now() - 61_000) } });
    expect((await client.call(resend, { body: { purpose: "REGISTER" } })).status).toBe(200);
    const second = latestCode(EMAIL);
    if (first !== second) expect((await client.call(verify, { body: { code: first } })).status).toBe(422);
    expect((await client.call(verify, { body: { code: second } })).status).toBe(200);
  });
  it.each([
    [{ name: "", email: EMAIL, password: PASSWORD }, "name"], [{ name: "A", email: "nope", password: PASSWORD }, "email"], [{ name: "A", email: EMAIL, password: "short" }, "password"],
  ])("validates input %#", async (body, field) => {
    const result = await new TestClient().call(begin, { body });
    expect(result.status).toBe(422);
    expect(result.json.error.fields).toHaveProperty(field);
  });
});

describe("sign-in and sessions", () => {
  it("signs in, signs out, and stores only a hash of the token", async () => {
    await register(EMAIL);
    const client = new TestClient();
    const result = await client.call(login, { body: { email: EMAIL, password: PASSWORD } });
    expect(result.status).toBe(200);
    const cookie = result.response.headers.getSetCookie().find((c) => c.startsWith("pb_session="))!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=lax/i);
    const token = client.cookies.get("pb_session")!;
    expect(await db.session.count({ where: { tokenHash: token } })).toBe(0);
    expect(await signedIn(client)).toBe(true);
    await client.call(logout, { method: "POST" });
    client.cookies.set("pb_session", token);
    expect(await signedIn(client)).toBe(false);
  });
  it("gives the same answer for a wrong password and an unknown email", async () => {
    await register(EMAIL);
    const wrong = await new TestClient().call(login, { body: { email: EMAIL, password: "not the password" } });
    const unknown = await new TestClient().call(login, { body: { email: "nobody@pakka.test", password: "not the password" } });
    expect(wrong.status).toBe(401);
    expect(unknown.json).toEqual(wrong.json);
  });
  it("rejects expired sessions", async () => {
    const client = await register(EMAIL);
    await db.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1) } });
    expect(await signedIn(client)).toBe(false);
  });
  it("signs out other devices", async () => {
    const first = await register(EMAIL);
    const second = new TestClient();
    await second.call(login, { body: { email: EMAIL, password: PASSWORD } });
    expect((await second.call(signOutOthers, { method: "DELETE" })).json.count).toBe(1);
    expect([await signedIn(first), await signedIn(second)]).toEqual([false, true]);
  });
});

describe("password changes", () => {
  it("resets with a code and ends every old session", async () => {
    const old = await register(EMAIL);
    const client = new TestClient();
    expect((await client.call(forgot, { body: { email: EMAIL } })).status).toBe(202);
    await vi.waitFor(() => expect(outbox.at(-1)?.subject).toMatch(/reset/));
    const done = await client.call(reset, { body: { code: latestCode(EMAIL), password: "a brand new password" } });
    expect(done.status).toBe(200);
    expect(await signedIn(old)).toBe(false);
    expect((await new TestClient().call(login, { body: { email: EMAIL, password: PASSWORD } })).status).toBe(401);
    expect((await new TestClient().call(login, { body: { email: EMAIL, password: "a brand new password" } })).status).toBe(200);
  });
  it("answers the same for an unknown address and sends nothing", async () => {
    const result = await new TestClient().call(forgot, { body: { email: "nobody@pakka.test" } });
    expect([result.status, result.json]).toEqual([202, { ok: true }]);
    expect(outbox).toHaveLength(0);
  });
  it("needs the current password in settings", async () => {
    const client = await register(EMAIL);
    const wrong = await client.call(changePassword, { body: { currentPassword: "nope", newPassword: "a brand new password" } });
    expect(wrong.json.error.fields).toHaveProperty("currentPassword");
    expect((await client.call(changePassword, { body: { currentPassword: PASSWORD, newPassword: "a brand new password" } })).status).toBe(200);
  });
  it("updates the display name", async () => {
    const client = await register(EMAIL);
    expect((await client.call(updateAccount, { method: "PATCH", body: { name: "Asha R", role: "ADMIN" } })).status).toBe(200);
    expect(await db.user.findFirst()).toMatchObject({ name: "Asha R", role: "USER" });
  });
});

describe("Google", () => {
  beforeEach(() => {
    google.claims = { sub: "g-1", email: "asha@gmail.com", email_verified: true, name: "Asha Rao" };
  });

  async function continueWithGoogle(client: TestClient, claims = {}, query = "") {
    const started = await client.call(googleStart, { path: `/api/auth/google${query}` });
    const url = new URL(started.response.headers.get("location")!);
    google.claims = { ...google.claims, nonce: url.searchParams.get("nonce"), ...claims };
    const back = await client.call(googleCallback, { path: `/api/auth/google/callback?code=abc&state=${url.searchParams.get("state")}` });
    return { url, location: back.response.headers.get("location")! };
  }

  it("uses state, nonce and PKCE, and creates a verified account", async () => {
    const client = new TestClient();
    const { url, location } = await continueWithGoogle(client);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(location).toBe("http://localhost:3000/dashboard");
    expect(await signedIn(client)).toBe(true);
    expect(await db.user.findFirst({ include: { accounts: true } })).toMatchObject({ email: "asha@gmail.com", accounts: [{ providerAccountId: "g-1" }] });
  });
  it("returns to the same account next time, even after the Google email changes", async () => {
    await continueWithGoogle(new TestClient());
    await continueWithGoogle(new TestClient(), { email: "renamed@gmail.com" });
    expect(await db.user.count()).toBe(1);
  });
  it("links to an existing account when Google is the authority for the address", async () => {
    await register("asha@gmail.com");
    await continueWithGoogle(new TestClient());
    expect([await db.user.count(), await db.account.count()]).toEqual([1, 1]);
  });
  it("does not auto-link an address Google is not the authority for", async () => {
    await register(EMAIL);
    const { location } = await continueWithGoogle(new TestClient(), { email: EMAIL });
    expect(location).toContain("/login?error=LINK_REQUIRED");
    expect(await db.account.count()).toBe(0);
  });
  it("lets a signed-in user connect Google", async () => {
    const client = await register(EMAIL);
    const { location } = await continueWithGoogle(client, { email: "other@company.test" }, "?link=1");
    expect(location).toBe("http://localhost:3000/dashboard/settings");
    expect(await db.account.findFirst({ include: { user: true } })).toMatchObject({ user: { email: EMAIL } });
  });
  it("creates one account when two callbacks race", async () => {
    await Promise.all([continueWithGoogle(new TestClient(), {}), register("asha@gmail.com").catch(() => {})]);
    expect(await db.user.count({ where: { email: "asha@gmail.com" } })).toBe(1);
  });
});
