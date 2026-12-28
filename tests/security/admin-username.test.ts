import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { POST as changePassword } from "@/app/api/account/password/route";
import { PATCH as adminUser } from "@/app/api/admin/users/[id]/route";
import { POST as adminLogin } from "@/app/api/auth/admin/route";
import { POST as forgot } from "@/app/api/auth/forgot/route";
import { GET as googleCallback } from "@/app/api/auth/google/callback/route";
import { GET as googleStart } from "@/app/api/auth/google/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as resend } from "@/app/api/auth/resend/route";
import { POST as reset } from "@/app/api/auth/reset/route";
import { GET as list } from "@/app/api/invoices/route";
import { getDb } from "@/lib/db";
let db: Awaited<ReturnType<typeof getDb>>;
beforeAll(async () => { db = await getDb(); });
import { listAuditLogs, listUsers } from "@/modules/admin/service";
import { placeholderEmail } from "@/modules/auth/admin-username";
import { createSession } from "@/modules/auth/session";
import { sendMail } from "@/modules/mail/send";
import { latestCode, outbox, PASSWORD, register, TestClient } from "../setup/client";
import { makeUser } from "../setup/fixtures";
import { runInTerminal } from "../setup/terminal";

const google = vi.hoisted(() => ({ claims: {} as Record<string, unknown> }));
vi.mock("google-auth-library", async (original) => ({
  ...(await original<object>()),
  OAuth2Client: class {
    generateAuthUrl(options: Record<string, string>) { return `https://accounts.google.test/auth?${new URLSearchParams(options)}`; }
    async getToken() { return { tokens: { id_token: "signed" } }; }
    async verifyIdToken() { return { getPayload: () => google.claims }; }
  },
}));

const KEY = process.env.ADMIN_ROUTE_SECRET!;
const EMAIL = "asha@gmail.com";
const USERNAME = "asha.desk";
const NEW_PASSWORD = "a different long one";

const byUsername = (body: Record<string, unknown> = {}, client = new TestClient()) => client.call(adminLogin, { body: { key: KEY, username: USERNAME, password: PASSWORD, ...body } });
const byEmail = (email = EMAIL, password = PASSWORD, client = new TestClient()) => client.call(login, { body: { email, password } });
const signedIn = async (client: TestClient) => (await client.call(list)).status === 200;
const reply = ({ status, json, response }: Awaited<ReturnType<typeof byEmail>>) => ({ status, json, cookies: response.headers.getSetCookie() });
const account = (email = EMAIL) => db.user.findUniqueOrThrow({ where: { email } });
const actions = async () => (await db.auditLog.findMany({ orderBy: { createdAt: "asc" } })).map((entry) => entry.action);

/** An account that signed up like a customer and is now an admin with a username. It is signed out. */
async function makeAdmin() {
  await register(EMAIL);
  await db.session.deleteMany();
  outbox.length = 0;
  return db.user.update({ where: { email: EMAIL }, data: { role: "ADMIN", adminUsername: USERNAME } });
}

/** Goes to Google and back. Returns where the browser ends up. */
async function continueWithGoogle(client: TestClient, claims: Record<string, unknown>, query = "") {
  const started = await client.call(googleStart, { path: `/api/auth/google${query}` });
  const url = new URL(started.response.headers.get("location")!);
  google.claims = { email_verified: true, name: "G", nonce: url.searchParams.get("nonce"), ...claims };
  const back = await client.call(googleCallback, { path: `/api/auth/google/callback?code=abc&state=${url.searchParams.get("state")}` });
  return back.response.headers.get("location")!.replace("http://localhost:3000", "");
}

describe("an admin with a username", () => {
  it("logs in with the username and password, and the reply names neither", async () => {
    const { id } = await makeAdmin();
    const client = new TestClient();
    const result = await byUsername({ username: ` ${USERNAME.toUpperCase()} ` }, client);
    expect([result.status, result.json]).toEqual([200, { ok: true }]);
    expect(await signedIn(client)).toBe(true);
    expect(await db.session.findMany({ select: { userId: true } })).toEqual([{ userId: id }]);
    expect(await actions()).toEqual(["admin.login"]);
    expect(JSON.stringify([...result.response.headers])).not.toMatch(/asha/i);
  });
  it("needs all three: the address alone, or the right login at a wrong address, opens nothing", async () => {
    await makeAdmin();
    const wrongPassword = await byUsername({ password: "wrong password" });
    expect(reply(wrongPassword)).toEqual({ status: 401, json: { error: { code: "BAD_CREDENTIALS", message: "The username or password is not right." } }, cookies: [] });
    // A username that nobody has looks the same.
    expect(reply(await byUsername({ username: "nobody.here" }))).toEqual(reply(wrongPassword));
    for (const key of ["", "admin", `${KEY.slice(0, -1)}x`, KEY.toUpperCase()]) expect(reply(await byUsername({ key })), key).toMatchObject({ status: 404, cookies: [] });
    for (const body of [{ key: undefined }, { username: undefined }, { password: "" }, { username: EMAIL }, { username: { not: "" } }]) expect(reply(await byUsername(body))).toMatchObject({ status: 422, cookies: [] });
    expect(await db.session.count()).toBe(0);
    await vi.waitFor(async () => expect(await actions()).toEqual(["admin.login_failed"]));
  });
  it("cannot log in with the email, and the reply is the one for a wrong password", async () => {
    await makeAdmin();
    const right = await byEmail();
    expect(reply(right)).toEqual({ status: 401, json: { error: { code: "BAD_CREDENTIALS", message: "The email or password is not right." } }, cookies: [] });
    expect(reply(await byEmail(EMAIL, "wrong password"))).toEqual(reply(right));
    expect(reply(await byEmail("nobody@pakka.test"))).toEqual(reply(right));
    expect(await db.session.count()).toBe(0);
    await vi.waitFor(async () => expect(await actions()).toEqual(["admin.login_failed", "admin.login_failed"]));
  });
  it("gets no code by email, and the reply is the one for an unknown address", async () => {
    const before = await makeAdmin();
    const client = new TestClient();
    const known = await client.call(forgot, { body: { email: EMAIL } });
    const unknown = await new TestClient().call(forgot, { body: { email: "nobody@pakka.test" } });
    expect([known.status, known.json]).toEqual([unknown.status, unknown.json]);
    await client.call(resend, { body: { purpose: "RESET_PASSWORD" } });
    await new Promise((done) => setTimeout(done, 200));
    expect(outbox).toEqual([]);
    for (const code of ["000000", "123456"]) expect((await client.call(reset, { body: { code, password: NEW_PASSWORD } })).status).toBeGreaterThanOrEqual(400);
    expect((await account()).passwordHash).toBe(before.passwordHash);
  });
  it("cannot use a code that was sent before the username was set", async () => {
    const owner = await register(EMAIL);
    outbox.length = 0;
    await owner.call(forgot, { body: { email: EMAIL } });
    await vi.waitFor(() => latestCode(EMAIL));
    await db.session.deleteMany();
    const { passwordHash } = await db.user.update({ where: { email: EMAIL }, data: { role: "ADMIN", adminUsername: USERNAME } });
    expect((await owner.call(reset, { body: { code: latestCode(EMAIL), password: NEW_PASSWORD } })).json.error.code).toBe("ADMIN_USERNAME");
    expect((await account()).passwordHash).toBe(passwordHash);
    expect(await db.session.count()).toBe(0);
  });
  it("cannot use Google, whether it was connected before or not", async () => {
    const { id } = await makeAdmin();
    const claims = { sub: "g-1", email: EMAIL };
    const client = new TestClient();
    expect(await continueWithGoogle(client, claims)).toBe("/login?error=GOOGLE_NOT_ALLOWED");
    expect(await db.account.count()).toBe(0);
    await db.account.create({ data: { provider: "GOOGLE", providerAccountId: "g-1", userId: id } });
    expect(await continueWithGoogle(client, claims)).toBe("/login?error=GOOGLE_NOT_ALLOWED");
    expect(await signedIn(client)).toBe(false);
    expect(await db.session.count()).toBe(0);
  });
  it("cannot connect Google from settings", async () => {
    await makeAdmin();
    const client = new TestClient();
    await byUsername({}, client);
    expect(await continueWithGoogle(client, { sub: "g-2", email: "other@gmail.com" }, "?link=1")).toContain("error=GOOGLE_NOT_ALLOWED");
    expect(await db.account.count()).toBe(0);
  });
  // Every way in ends in createSession, so this also covers one that is added later or that raced with the change.
  it("gets no session from code that did not check the username", async () => {
    const { id, passwordHash } = await makeAdmin();
    for (const checked of [undefined, {}, { passwordHash: passwordHash! }, { adminUsername: "someone.else" }]) await expect(createSession(id, null, checked)).rejects.toMatchObject({ status: 401 });
    expect(await db.session.count()).toBe(0);
    const customer = await makeUser();
    await expect(createSession(customer.id, null, { adminUsername: USERNAME })).rejects.toMatchObject({ status: 401 });
  });
  it("loses the way in when suspended, and all admin access with the role", async () => {
    const { id } = await makeAdmin();
    const client = new TestClient();
    await byUsername({}, client);
    await db.user.update({ where: { id }, data: { status: "SUSPENDED" } });
    expect(await signedIn(client)).toBe(false);
    expect((await byUsername()).json.error.code).toBe("SUSPENDED");
    await db.user.update({ where: { id }, data: { status: "ACTIVE", role: "USER", adminUsername: null } });
    expect((await byUsername()).status).toBe(401);
    expect((await byEmail()).status).toBe(200);
  });
  it("changes the password in settings like anyone else", async () => {
    await makeAdmin();
    const client = new TestClient();
    await byUsername({}, client);
    expect((await client.call(changePassword, { body: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD } })).status).toBe(200);
    expect((await byUsername()).status).toBe(401);
    expect((await byUsername({ password: NEW_PASSWORD })).status).toBe(200);
  });
  it("with a short password from before is sent to the server command, not to the email reset", async () => {
    await makeAdmin();
    const { hashPassword } = await import("@/modules/auth/password");
    await db.user.updateMany({ data: { passwordHash: await hashPassword("ten chars!") } });
    const { status, json } = await byUsername({ password: "ten chars!" });
    expect([status, json.error.code]).toEqual([403, "WEAK_ADMIN_PASSWORD"]);
    expect(json.error.message).toContain("npm run admin:password");
  });
  it("is protected from guessing like every account, without saying whether the username exists", async () => {
    await makeAdmin();
    const guess = async (username: string) => {
      const client = new TestClient("198.51.100.20");
      const replies = [];
      for (let i = 0; i < 9; i++) replies.push(await byUsername({ username, password: "wrong password" }, client));
      return replies.map(({ status, json }) => [status, json.error.code]);
    };
    const real = await guess(USERNAME);
    expect(real).toEqual([...Array(8).fill([401, "BAD_CREDENTIALS"]), [429, "RATE_LIMITED"]]);
    expect(await guess("nobody.here")).toEqual(real);
  });
});

describe("everyone else", () => {
  it("logs in, resets a password and uses Google with an email as before", async () => {
    await makeAdmin();
    await register("ravi@gmail.com");
    expect((await byEmail("ravi@gmail.com")).status).toBe(200);
    const client = new TestClient("203.0.113.40");
    await client.call(forgot, { body: { email: "ravi@gmail.com" } });
    await vi.waitFor(() => latestCode("ravi@gmail.com"));
    expect((await client.call(reset, { body: { code: latestCode("ravi@gmail.com"), password: NEW_PASSWORD } })).status).toBe(200);
    expect(await signedIn(client)).toBe(true);
    const viaGoogle = new TestClient("203.0.113.41");
    expect(await continueWithGoogle(viaGoogle, { sub: "g-9", email: "ravi@gmail.com" })).toBe("/dashboard");
    expect(await signedIn(viaGoogle)).toBe(true);
  });
  it("gets nothing from the admin login, even at the right address", async () => {
    await register("ravi@pakka.test");
    await db.session.deleteMany();
    for (const username of ["ravi@pakka.test", "ravi"]) expect(reply(await byUsername({ username })), username).toMatchObject({ status: username === "ravi" ? 401 : 422, cookies: [] });
    expect(await db.session.count()).toBe(0);
  });
  it("includes an admin who has no username yet: the email still works, so the change locks nobody out", async () => {
    await register(EMAIL);
    await db.user.updateMany({ data: { role: "ADMIN" } });
    expect((await byEmail()).status).toBe(200);
  });
});

describe("the database", () => {
  const set = (id: string, adminUsername: string) => db.user.update({ where: { id }, data: { adminUsername } });
  it("keeps a username to admins, in one form, and to one account", async () => {
    const [admin, other, user] = [await makeUser(undefined, "ADMIN"), await makeUser(undefined, "ADMIN"), await makeUser()];
    await set(admin.id, USERNAME);
    await expect(set(user.id, "ravi.desk"), "customer").rejects.toThrow();
    await expect(set(other.id, USERNAME), "taken").rejects.toThrow();
    for (const value of ["", "abc", "Asha.desk", "1asha", "asha@pakka.test", "asha desk", "a".repeat(33), "asha\n"]) await expect(set(other.id, value), JSON.stringify(value)).rejects.toThrow();
    await expect(db.user.update({ where: { id: admin.id }, data: { role: "USER" } }), "role without the username").rejects.toThrow();
    expect(await db.user.findMany({ where: { adminUsername: { not: null } }, select: { id: true } })).toEqual([{ id: admin.id }]);
  });
  it("gains only an empty column and its rules: the migration changes and removes nothing", () => {
    const sql = readFileSync("prisma/migrations/20261226120000_admin_username/migration.sql", "utf8").replace(/^--.*$/gm, "").trim();
    expect(sql.split(";").map((statement) => statement.trim().split(/\s+/).slice(0, 5).join(" ")).filter(Boolean)).toEqual(['ALTER TABLE "User" ADD COLUMN', 'CREATE UNIQUE INDEX "User_adminUsername_key" ON', 'ALTER TABLE "User" ADD CONSTRAINT']);
    expect(sql).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|INSERT|NOT NULL)\b/);
  });
});

describe("making and removing admins in the admin area", () => {
  async function scene() {
    const boss = new TestClient();
    await makeAdmin();
    await byUsername({}, boss);
    await register("ravi@pakka.test", new TestClient("203.0.113.50"));
    const { id } = await account("ravi@pakka.test");
    return { id, act: (body: unknown) => boss.call(adminUser, { method: "PATCH", params: { id }, body }) };
  }
  const promote = (username?: string) => ({ action: "set_role", role: "ADMIN", ...(username !== undefined && { username }) });

  it("gives a new admin a username, which replaces the email login, and leaves it out of the log", async () => {
    const { id, act } = await scene();
    expect((await act(promote("Ravi.Desk"))).json).toEqual({ ok: true });
    expect(await account("ravi@pakka.test")).toMatchObject({ role: "ADMIN", adminUsername: "ravi.desk" });
    expect(await db.session.count({ where: { userId: id } })).toBe(0);
    expect((await byEmail("ravi@pakka.test")).status).toBe(401);
    expect((await byUsername({ username: "ravi.desk" })).status).toBe(200);
    expect(JSON.stringify(await db.auditLog.findMany())).not.toMatch(/ravi\.desk/i);
  });
  it("refuses a missing, malformed or taken username, and changes nothing", async () => {
    const { act } = await scene();
    for (const body of [promote(), promote(""), promote("ravi@pakka.test")]) expect((await act(body)).json.error).toMatchObject({ code: "VALIDATION", fields: { username: expect.any(String) } });
    const taken = await act(promote(USERNAME));
    expect([taken.status, taken.json.error]).toEqual([409, expect.objectContaining({ code: "USERNAME_TAKEN", fields: { username: expect.any(String) } })]);
    expect(await account("ravi@pakka.test")).toMatchObject({ role: "USER", adminUsername: null });
    expect(await actions()).toEqual(["admin.login"]);
  });
  it("does not let one admin rename another, and takes the username away with the role", async () => {
    const { act } = await scene();
    await act(promote("ravi.desk"));
    expect((await act(promote("ravi.new"))).json.error.code).toBe("ALREADY_ADMIN");
    expect(await account("ravi@pakka.test")).toMatchObject({ adminUsername: "ravi.desk" });
    expect((await act({ action: "set_role", role: "USER" })).status).toBe(200);
    expect(await account("ravi@pakka.test")).toMatchObject({ role: "USER", adminUsername: null });
    expect((await byUsername({ username: "ravi.desk" })).status).toBe(401);
    expect((await byEmail("ravi@pakka.test")).status).toBe(200);
  });
});

describe("npm run admin:username", () => {
  const change = (answers: string[], options = {}) => runInTerminal("scripts/admin-username.mjs", answers, options);
  /** The account as it is today: an admin who logs in with an email. */
  async function emailAdmin() {
    const client = await register(EMAIL);
    const user = await db.user.update({ where: { email: EMAIL }, data: { role: "ADMIN" } });
    await db.auditLog.create({ data: { action: "admin.bootstrap", targetType: "User", targetId: user.id } });
    return { client, user };
  }
  const everything = async () => [await db.user.findMany({ orderBy: { id: "asc" } }), await db.session.count(), await db.auditLog.findMany({ orderBy: { createdAt: "asc" } })];

  it("adds the username and keeps the password, role, data and history; the old session and the email login end", async () => {
    const { client, user } = await emailAdmin();
    const history = await db.auditLog.findMany();
    const { status, output } = await change([` ${EMAIL.toUpperCase()} `, " Asha.Desk ", "yes"]);
    expect([status, output]).toEqual([0, expect.stringContaining("The username is saved")]);
    expect(output).not.toContain(KEY);
    expect(output).not.toContain(new URL(process.env.DATABASE_URL!).password);

    expect(await account()).toEqual({ ...user, adminUsername: USERNAME, updatedAt: expect.any(Date) });
    const log = await db.auditLog.findMany({ orderBy: { createdAt: "asc" } });
    expect(log.slice(0, -1)).toEqual(history);
    expect(log.at(-1)).toMatchObject({ action: "admin.username.set_from_server", targetId: user.id, metadata: null });
    expect(await signedIn(client)).toBe(false);
    expect((await byEmail()).status).toBe(401);
    expect((await byUsername()).status).toBe(200);
  });
  it("changes a username that is already set", async () => {
    await makeAdmin();
    expect((await change([USERNAME, "new.name", "YES"])).status).toBe(0);
    expect((await byUsername()).status).toBe(401);
    expect((await byUsername({ username: "new.name" })).status).toBe(200);
  });
  it.each([
    ["an answer other than yes", [EMAIL, USERNAME, "y"], "Nothing was changed"], ["Ctrl+C at the last question", [EMAIL, USERNAME, "\u0003"], "Cancelled"], ["an email as the username", [EMAIL, "asha@pakka.test"], "Use 4 to 32"],
    ["a username that is taken", [EMAIL, "taken.name", "yes"], "Another admin has that username"], ["an unknown address", ["nobody@pakka.test"], "No active admin"], ["a customer", ["ravi@pakka.test"], "No active admin"],
  ])("changes nothing after %s", async (_, answers, message) => {
    await emailAdmin();
    await register("ravi@pakka.test");
    await db.user.update({ where: { id: (await makeUser(undefined, "ADMIN")).id }, data: { adminUsername: "taken.name" } });
    const before = await everything();
    const { status, output } = await change(answers);
    expect([status, output]).toEqual([1, expect.stringContaining(message)]);
    expect(await everything()).toEqual(before);
  });
  it("refuses whatever would lock the admin out, and answers that do not come from a person", async () => {
    await emailAdmin();
    expect(await change([], { env: { ADMIN_ROUTE_SECRET: "" } })).toMatchObject({ status: 1, output: expect.stringContaining("Set ADMIN_ROUTE_SECRET first") });
    expect(await change([], { tty: false })).toMatchObject({ status: 1, output: expect.stringContaining("in a terminal window") });
    expect(await change([], { args: [EMAIL, USERNAME] })).toMatchObject({ status: 1, output: expect.stringContaining("nothing after it") });
    await db.user.updateMany({ data: { passwordHash: null } });
    expect(await change([EMAIL])).toMatchObject({ status: 1, output: expect.stringContaining("no password") });
    await db.user.updateMany({ data: { status: "SUSPENDED" } });
    expect(await change([EMAIL])).toMatchObject({ status: 1, output: expect.stringContaining("No active admin") });
    expect((await account()).adminUsername).toBeNull();
  });
});

describe("an admin made without an email", () => {
  it("is shown by username, never by the stand-in address, and is never written to", async () => {
    const id = crypto.randomUUID();
    await db.user.create({ data: { id, email: placeholderEmail(id), name: "Admin", role: "ADMIN", adminUsername: "first.admin", emailVerifiedAt: new Date() } });
    await db.auditLog.create({ data: { action: "admin.login", actorId: id, targetType: "User", targetId: id } });
    expect((await listUsers({ search: "first.adm" })).users).toEqual([expect.objectContaining({ id, label: "first.admin" })]);
    expect((await listAuditLogs()).logs).toEqual([expect.objectContaining({ actor: "first.admin", target: "first.admin" })]);
    expect(JSON.stringify([await listUsers({}), await listAuditLogs()])).not.toContain("admin.invalid");
    await sendMail({ to: placeholderEmail(id), subject: "s", text: "t", html: "h" });
    expect(outbox).toEqual([]);
    await sendMail({ to: "ravi@pakka.test", subject: "s", text: "t", html: "h" });
    expect(outbox).toHaveLength(1);
  });
});
