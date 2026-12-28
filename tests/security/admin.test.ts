import { execFile, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as adminSync } from "@/app/api/admin/subscriptions/[id]/sync/route";
import { PATCH as adminUser } from "@/app/api/admin/users/[id]/route";
import { PATCH as updateAccount } from "@/app/api/account/route";
import nextConfig from "../../next.config";
import { POST as adminLogin } from "@/app/api/auth/admin/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as beginRegister } from "@/app/api/auth/register/route";
import { POST as verify } from "@/app/api/auth/verify/route";
import { PUT as saveBusiness } from "@/app/api/business/route";
import { GET as list } from "@/app/api/invoices/route";
import { getDb } from "@/lib/db";
let db: Awaited<ReturnType<typeof getDb>>;
beforeAll(async () => { db = await getDb(); });
import { resetEnvCache } from "@/lib/env";
import { adminBase, requireAdminLogin, requirePageAdmin } from "@/modules/auth/session";
import { PASSWORD, latestCode, register, TestClient } from "../setup/client";
import { makePremium, makeUser } from "../setup/fixtures";
import { runInTerminal } from "../setup/terminal";

/** The cookies a page would see. API routes read theirs from the request instead. */
const page = vi.hoisted(() => ({ cookies: new Map<string, string>() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (name: string) => (page.cookies.has(name) ? { value: page.cookies.get(name)! } : undefined) }) }));

const ROUTE_SECRET = process.env.ADMIN_ROUTE_SECRET!;
const role = async (email: string) => (await db.user.findUniqueOrThrow({ where: { email } })).role;
const files = (folder: string, name: string) =>
  readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((file) => path.basename(file) === name).map((file) => path.join(folder, file));

const logInAsAdmin = (username: string, password: string, client = new TestClient()) => client.call(adminLogin, { body: { key: ROUTE_SECRET, username, password } });

/** Runs the real script the way an operator does, against this worker's database. */
function grant(...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, ["scripts/grant-admin.mjs", ...args], { encoding: "utf8", env: { ...process.env } });
  return { status, output: stdout + stderr };
}

describe("every admin file is guarded", () => {
  // New pages and routes are found on disk, so one added without a guard fails here.
  it("each page checks the address and role itself, not only the layout", () => {
    const pages = files("src/app/admin", "page.tsx");
    // Nothing may answer at a fixed address such as /admin.
    for (const file of pages) expect(file).toContain(path.join("src/app/admin/[key]"));
    expect(pages.length).toBeGreaterThanOrEqual(5);
    for (const file of [...pages, "src/app/admin/[key]/layout.tsx"]) expect(readFileSync(file, "utf8"), file).toMatch(/await requirePageAdmin\(params\)/);
  });
  it("the only page outside that guard is the login page, which checks the address and shows no data", () => {
    const others = files("src/app", "page.tsx").filter((file) => file.includes("[key]") && !file.startsWith(path.join("src/app/admin")));
    expect(others).toEqual([path.join("src/app/(auth)/admin/[key]/login/page.tsx")]);
    const code = readFileSync(others[0]!, "utf8");
    expect(code).toMatch(/await requireAdminLogin\(params\);/);
    expect(code).not.toMatch(/@\/lib\/db|@\/modules\/admin/);
  });
  it("each API handler goes through the admin wrapper", () => {
    const routes = files("src/app/api/admin", "route.ts");
    expect(routes.length).toBeGreaterThanOrEqual(2);
    for (const file of routes) {
      const handlers = readFileSync(file, "utf8").match(/export (const|(async )?function) [A-Z]+.*/g) ?? [];
      expect(handlers.length, file).toBeGreaterThan(0);
      for (const handler of handlers) expect(handler, file).toMatch(/^export const [A-Z]+ = route\("admin", /);
    }
  });
});

describe("the admin address", () => {
  afterEach(() => { page.cookies.clear(); vi.unstubAllEnvs(); resetEnvCache(); });
  const open = (key: string) => requirePageAdmin(Promise.resolve({ key })).then((user) => user.email, (error: { digest?: string }) => error.digest);
  const NOT_FOUND = "NEXT_HTTP_ERROR_FALLBACK;404";

  it("opens only for an admin at the exact address", async () => {
    const client = await register("a@pakka.test");
    // A visitor goes to log in, at an address they already have. A wrong address says nothing.
    expect(await open(ROUTE_SECRET), "visitor").toBe(`NEXT_REDIRECT;replace;/admin/${ROUTE_SECRET}/login;307;`);
    expect(await open(`${ROUTE_SECRET.slice(0, -1)}x`), "visitor, wrong address").toBe(NOT_FOUND);
    page.cookies = client.cookies;
    expect(await open(ROUTE_SECRET), "ordinary user").toBe(NOT_FOUND);
    await db.user.updateMany({ data: { role: "ADMIN" } });
    expect(await open(ROUTE_SECRET)).toBe("a@pakka.test");
    for (const key of ["", "admin", "users", "undefined", ROUTE_SECRET.toUpperCase(), ROUTE_SECRET.slice(0, -1), `${ROUTE_SECRET}x`]) expect(await open(key), key).toBe(NOT_FOUND);
  });
  it("shows its login page to visitors, sends an admin on, and is a 404 for everyone else", async () => {
    const openLogin = (key: string) => requireAdminLogin(Promise.resolve({ key })).then(() => "form", (error: { digest?: string }) => error.digest);
    const client = await register("a@pakka.test");
    expect(await openLogin(ROUTE_SECRET), "visitor").toBe("form");
    for (const key of ["", "admin", `${ROUTE_SECRET}x`]) expect(await openLogin(key), key).toBe(NOT_FOUND);
    page.cookies = client.cookies;
    expect(await openLogin(ROUTE_SECRET), "ordinary user").toBe(NOT_FOUND);
    await db.user.updateMany({ data: { role: "ADMIN" } });
    expect(await openLogin(ROUTE_SECRET), "admin").toBe(`NEXT_REDIRECT;replace;/admin/${ROUTE_SECRET};307;`);
    vi.stubEnv("ADMIN_ROUTE_SECRET", "");
    resetEnvCache();
    page.cookies = new Map();
    for (const key of ["", ROUTE_SECRET]) expect(await openLogin(key), "switched off").toBe(NOT_FOUND);
    expect((await logInAsAdmin("anyone", PASSWORD)).status).toBe(404);
  });
  it.each(["", undefined])("is off for everyone while the secret is %j", async (value) => {
    page.cookies = (await register("a@pakka.test")).cookies;
    await db.user.updateMany({ data: { role: "ADMIN" } });
    vi.stubEnv("ADMIN_ROUTE_SECRET", value);
    resetEnvCache();
    expect(adminBase()).toBeUndefined();
    for (const key of ["", "undefined", ROUTE_SECRET]) expect(await open(key)).toBe(NOT_FOUND);
  });
  it.each(["admin", "short-secret", "has/a/slash/0123456789abcdefghijklmnop", "has a space 0123456789abcdefghijklmnop", process.env.AUTH_SECRET!])("turns only the admin pages off when the secret is weak or reused, and says why", async (value) => {
    page.cookies = (await register("a@pakka.test")).cookies;
    await db.user.updateMany({ data: { role: "ADMIN" } });
    vi.stubEnv("ADMIN_ROUTE_SECRET", value);
    resetEnvCache();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await open(value)).toBe(NOT_FOUND);
    expect(adminBase()).toBeUndefined();
    expect(log.mock.calls).toEqual([[expect.stringContaining("ADMIN_ROUTE_SECRET must be")]]);
    // The word "admin" is in the message for its own sake.
    if (value !== "admin") expect(String(log.mock.calls)).not.toContain(value);
    log.mockRestore();
    // Everyone can still log in, and the admin API still asks for the role.
    expect((await new TestClient().call(login, { body: { email: "a@pakka.test", password: PASSWORD } })).status).toBe(200);
    expect((await new TestClient().call(adminUser, { method: "PATCH", params: { id: "x" }, body: {} })).status).toBe(401);
  });
  it("keeps all three settings out of browser code", () => {
    const sources = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((file) => /\.tsx?$/.test(file) && !file.startsWith("generated")).map((file) => ({ file, code: readFileSync(path.join("src", file), "utf8") }));
    expect(sources.filter(({ code }) => code.includes("ADMIN_ROUTE_SECRET")).map(({ file }) => file.replaceAll("\\", "/")).sort()).toEqual(["lib/env.ts", "modules/auth/session.ts"]);
    for (const file of ["src/lib/env.ts", "src/modules/auth/session.ts"]) expect(readFileSync(file, "utf8")).toContain('import "server-only";');
    for (const { file, code } of sources) expect(code, file).not.toMatch(/ADMIN_BOOTSTRAP|NEXT_PUBLIC_ADMIN/);
    // "next dev" prints every request, so it has to skip this one.
    const { ignore } = (nextConfig.logging as { incomingRequests: { ignore: RegExp[] } }).incomingRequests;
    for (const url of [`/admin/${ROUTE_SECRET}`, `/admin/${ROUTE_SECRET}/users?q=a`]) expect(ignore.some((pattern) => pattern.test(url)), url).toBe(true);
    // The example file ships empty, so nobody can end up with a published password.
    for (const name of ["ADMIN_ROUTE_SECRET", "ADMIN_BOOTSTRAP_USERNAME", "ADMIN_BOOTSTRAP_PASSWORD"]) expect(readFileSync(".env.example", "utf8")).toMatch(new RegExp(`^${name}=""\r?$`, "m"));
  });
});

describe("admin sign-in", () => {
  const signIn = (email: string, client = new TestClient()) => client.call(login, { body: { email, password: PASSWORD } });

  it("lasts 12 hours, is not extended by use and is written to the audit log", async () => {
    await register("admin@pakka.test");
    await register("user@pakka.test");
    const { id } = await db.user.update({ where: { email: "admin@pakka.test" }, data: { role: "ADMIN" } });
    await db.session.deleteMany();
    const admin = new TestClient();
    await signIn("admin@pakka.test", admin);
    await signIn("user@pakka.test");
    const hours = async (email: string) => ((await db.session.findFirstOrThrow({ where: { user: { email } } })).expiresAt.getTime() - Date.now()) / 3_600_000;
    expect(await hours("admin@pakka.test")).toBeCloseTo(12, 1);
    expect(await hours("user@pakka.test")).toBeCloseTo(720, 1);
    expect(await db.auditLog.findMany()).toEqual([expect.objectContaining({ action: "admin.login", actorId: id, targetId: id })]);

    await db.session.updateMany({ where: { userId: id }, data: { lastSeenAt: new Date(Date.now() - 11 * 3_600_000), expiresAt: new Date(Date.now() + 3_600_000) } });
    expect((await admin.call(list)).status).toBe(200);
    expect(await hours("admin@pakka.test")).toBeCloseTo(1, 1);
    await db.session.updateMany({ where: { userId: id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await admin.call(list)).status).toBe(401);
  });
  it("limits guesses at an admin's password without saying that it is an admin", async () => {
    await register("admin@pakka.test");
    await register("user@pakka.test");
    await db.user.update({ where: { email: "admin@pakka.test" }, data: { role: "ADMIN" } });
    const guess = async (email: string) => {
      const client = new TestClient("198.51.100.20");
      const replies = [];
      for (let i = 0; i < 9; i++) replies.push(await client.call(login, { body: { email, password: "wrong password" } }));
      return replies.map(({ status, json }) => [status, json.error.code]);
    };
    const onAdmin = await guess("admin@pakka.test");
    expect(onAdmin).toEqual([...Array(8).fill([401, "BAD_CREDENTIALS"]), [429, "RATE_LIMITED"]]);
    expect(await guess("user@pakka.test")).toEqual(onAdmin);
    expect(await guess("nobody@pakka.test")).toEqual(onAdmin);
  });
});

describe("the admin API", () => {
  const actions = [{ action: "set_role", role: "ADMIN", username: "mallory.desk" }, { action: "suspend" }, { action: "reactivate" }, { action: "sign_out" }];

  it("refuses visitors, made-up sessions and ordinary or paying users, and changes nothing", async () => {
    const target = await makeUser("target@pakka.test");
    const subscription = await makePremium(target.id);
    const forged = new TestClient();
    forged.cookies.set("pb_session", "A".repeat(43));
    const user = await register("user@pakka.test");
    const paying = await register("paying@pakka.test");
    await makePremium((await db.user.findUniqueOrThrow({ where: { email: "paying@pakka.test" } })).id);
    for (const [client, status] of [[new TestClient(), 401], [forged, 401], [user, 403], [paying, 403]] as const) {
      for (const body of actions) expect((await client.call(adminUser, { method: "PATCH", params: { id: target.id }, body })).status).toBe(status);
      expect((await client.call(adminSync, { method: "POST", params: { id: subscription.id } })).status).toBe(status);
    }
    expect(await db.user.findUnique({ where: { id: target.id } })).toMatchObject({ role: "USER", status: "ACTIVE" });
    expect(await db.auditLog.count()).toBe(0);
  });

  it("refuses a user who names their own account", async () => {
    const user = await register("user@pakka.test");
    const { id } = await db.user.findUniqueOrThrow({ where: { email: "user@pakka.test" } });
    expect((await user.call(adminUser, { method: "PATCH", params: { id }, body: { action: "set_role", role: "ADMIN", username: "mallory.desk" } })).status).toBe(403);
    expect(await role("user@pakka.test")).toBe("USER");
  });

  it("refuses an admin's browser when another site sends the request", async () => {
    const admin = await register("admin@pakka.test");
    await db.user.updateMany({ data: { role: "ADMIN" } });
    const target = await makeUser("target@pakka.test");
    for (const origin of ["https://evil.test", null]) {
      expect((await admin.call(adminUser, { method: "PATCH", params: { id: target.id }, headers: { origin }, body: { action: "suspend" } })).json.error.code).toBe("BAD_ORIGIN");
    }
    expect(await db.user.findUnique({ where: { id: target.id } })).toMatchObject({ status: "ACTIVE" });
  });

  it("limits an admin, and anyone refused, to 60 requests a minute", async () => {
    const admin = await register("admin@pakka.test", new TestClient("198.51.100.30"));
    await db.user.updateMany({ data: { role: "ADMIN" } });
    const { id } = await makeUser("target@pakka.test");
    for (const [client, before] of [[admin, 422], [new TestClient("198.51.100.31"), 401]] as const) {
      const statuses = (await Promise.all(Array.from({ length: 63 }, () => client.call(adminUser, { method: "PATCH", params: { id }, body: {} })))).map((r) => r.status);
      expect(statuses.filter((status) => status === before)).toHaveLength(60);
      expect(statuses.filter((status) => status === 429)).toHaveLength(3);
    }
    // The refused visitor used up only their own allowance.
    expect((await new TestClient("198.51.100.32").call(adminUser, { method: "PATCH", params: { id }, body: {} })).status).toBe(401);
  });

  it("accepts only the listed actions and roles", async () => {
    const admin = await register("admin@pakka.test");
    await db.user.updateMany({ data: { role: "ADMIN" } });
    const { id } = await makeUser("target@pakka.test");
    for (const body of [{ action: "set_role", role: "OWNER" }, { action: "delete" }, {}]) {
      expect((await admin.call(adminUser, { method: "PATCH", params: { id }, body })).status).toBe(422);
    }
  });
});

describe("a role sent by a user is ignored", () => {
  const claim = { role: "ADMIN", adminUsername: "mallory.desk", username: "mallory.desk", isAdmin: true, user: { role: "ADMIN" }, status: "ACTIVE" };

  it("when signing up", async () => {
    const client = new TestClient();
    await client.call(beginRegister, { body: { name: "Mallory", email: "m@pakka.test", password: PASSWORD, ...claim } });
    await client.call(verify, { body: { code: latestCode("m@pakka.test"), ...claim } });
    expect(await role("m@pakka.test")).toBe("USER");
  });
  it("when saving an account or business profile", async () => {
    const client = await register("m@pakka.test");
    await client.call(updateAccount, { method: "PATCH", body: { name: "Mallory", ...claim } });
    await client.call(saveBusiness, { method: "PUT", body: { name: "M Traders", stateCode: "27", ...claim } });
    expect(await role("m@pakka.test")).toBe("USER");
  });
});

describe("npm run admin:grant", () => {
  it("makes a verified account an admin, ends its sessions and records it", async () => {
    const client = await register("owner@pakka.test");
    const other = await register("other@pakka.test");
    expect(grant(" Owner@Pakka.test ", " Owner.Desk ")).toMatchObject({ status: 0, output: expect.stringContaining("is now an admin") });
    expect(await role("owner@pakka.test")).toBe("ADMIN");
    expect((await logInAsAdmin("owner.desk", PASSWORD)).status).toBe(200);
    expect((await new TestClient().call(login, { body: { email: "owner@pakka.test", password: PASSWORD } })).status).toBe(401);
    expect(await role("other@pakka.test")).toBe("USER");
    // The session from before the grant is not an admin session. It is no session at all.
    expect((await client.call(list)).status).toBe(401);
    expect((await other.call(list)).status).toBe(200);
    const { id } = await db.user.findUniqueOrThrow({ where: { email: "owner@pakka.test" } });
    expect(await db.auditLog.findMany({ where: { actorId: null, action: { not: "admin.login_failed" } } })).toEqual([expect.objectContaining({ action: "admin.role.grant_from_server", targetId: id, metadata: { before: { role: "USER" }, role: "ADMIN" } })]);
  });
  it("does nothing the second time", async () => {
    await register("owner@pakka.test");
    grant("owner@pakka.test", "owner.desk");
    expect(grant("owner@pakka.test", "another.name")).toMatchObject({ status: 0, output: expect.stringContaining("already an admin") });
    expect(await db.user.findMany({ select: { adminUsername: true } })).toEqual([{ adminUsername: "owner.desk" }]);
    expect(await db.auditLog.count()).toBe(1);
  });
  it("says when the new admin has no password, and refuses a username that is taken", async () => {
    await makeUser("first@pakka.test");
    await makeUser("second@pakka.test");
    expect(grant("first@pakka.test", "owner.desk").output).toContain("They have no password yet, run npm run admin:password");
    expect(grant("second@pakka.test", "owner.desk")).toMatchObject({ status: 1, output: expect.stringContaining("Another admin has that username") });
    expect(await role("second@pakka.test")).toBe("USER");
  });
  it("refuses addresses that never finished signing up, suspended accounts and bad input", async () => {
    await new TestClient().call(beginRegister, { body: { name: "Half", email: "half@pakka.test", password: PASSWORD } });
    await db.user.update({ where: { id: (await makeUser("gone@pakka.test")).id }, data: { status: "SUSPENDED" } });
    for (const [args, message] of [
      [["half@pakka.test", "half.desk"], "No account found"], [["gone@pakka.test", "gone.desk"], "is suspended"], [[], "Usage"], [["half@pakka.test"], "Usage"],
      [["a@pakka.test", "b.desk", "c.desk"], "Usage"], [["a@pakka.test", "b@pakka.test"], "Use 4 to 32"], [["' OR '1'='1", "some.desk"], "No account found"],
    ] as const) expect(grant(...args)).toMatchObject({ status: 1, output: expect.stringContaining(message) });
    expect(await db.user.count({ where: { role: "ADMIN" } })).toBe(0);
    expect(await db.auditLog.count()).toBe(0);
  });
  it("never prints the database address or password", async () => {
    const { hostname, password } = new URL(process.env.DATABASE_URL!);
    const good = process.env.DATABASE_URL;
    try {
      process.env.DATABASE_URL = good!.replace(password, "wrong-password-7731");
      const { status, output } = grant("owner@pakka.test", "owner.desk");
      expect(status).toBe(1);
      for (const secret of [password, "wrong-password-7731", hostname]) expect(output).not.toContain(secret);
    } finally { process.env.DATABASE_URL = good; }
  });
});

describe("npm run admin:bootstrap", () => {
  const USERNAME = "first.admin";
  const SECRET = "pass phrase for bootstrap 1";
  let folder = "";
  beforeEach(() => { folder = mkdtempSync(path.join(tmpdir(), "pakka-bootstrap-")); });
  afterEach(() => rmSync(folder, { recursive: true }));

  const envFile = () => readFileSync(path.join(folder, ".env"), "utf8");
  const lines = (username: string, password: string) => `# Kept: caf\u00e9\r\nOTHER="a=b #c"\r\nADMIN_BOOTSTRAP_USERNAME=${username}\r\nADMIN_BOOTSTRAP_PASSWORD=${password}\r\nLAST='x'\r\n`;
  /** Runs the real command in a folder with its own .env, against this worker's database. */
  async function bootstrap(file: string | null = lines(USERNAME, `"${SECRET}"`), extra: Record<string, string> = {}) {
    if (file !== null) writeFileSync(path.join(folder, ".env"), file);
    return new Promise<{ status: number; output: string }>((resolve) => {
      execFile(process.execPath, [path.resolve("scripts/bootstrap-admin.mjs")], { cwd: folder, env: { ...process.env, ...extra } },
        (error, stdout, stderr) => resolve({ status: error ? Number(error.code) : 0, output: stdout + stderr }));
    });
  }
  const admins = () => db.user.count({ where: { role: "ADMIN" } });

  it("makes an admin who can log in with the username only, keeps only a hash and leaves .env as it was", async () => {
    const { status, output } = await bootstrap();
    expect([status, output]).toEqual([0, "The first admin account is ready.\nLog in at your admin address with the username and password.\nAfter that first login, delete ADMIN_BOOTSTRAP_USERNAME and ADMIN_BOOTSTRAP_PASSWORD from .env. They do nothing now, and this command left them there.\n"]);
    expect(envFile()).toBe(lines(USERNAME, `"${SECRET}"`));

    const user = await db.user.findUniqueOrThrow({ where: { adminUsername: USERNAME } });
    expect(user).toMatchObject({ email: `${user.id}@admin.invalid`, role: "ADMIN", status: "ACTIVE", passwordHash: expect.stringMatching(/^scrypt\$15\$8\$3\$/) });
    expect(Math.abs(user.createdAt.getTime() - Date.now())).toBeLessThan(60_000);
    expect(await db.auditLog.findMany()).toEqual([expect.objectContaining({ action: "admin.bootstrap", targetId: user.id, metadata: null })]);
    expect(JSON.stringify([user, await db.auditLog.findMany()])).not.toContain(SECRET);
    for (const secret of [USERNAME, SECRET, ROUTE_SECRET, new URL(process.env.DATABASE_URL!).password]) expect(output).not.toContain(secret);

    expect((await logInAsAdmin(USERNAME, SECRET)).status).toBe(200);
    expect((await logInAsAdmin(USERNAME, `${SECRET}x`)).status).toBe(401);
    expect((await new TestClient().call(login, { body: { email: user.email, password: SECRET } })).status).toBe(401);
  });
  it("works once, even after that admin is gone", async () => {
    await bootstrap();
    const second = lines("second.admin", '"another pass phrase 2"');
    expect(await bootstrap(second)).toMatchObject({ status: 1, output: expect.stringContaining("already made") });
    await db.user.deleteMany();
    expect(await bootstrap(second)).toMatchObject({ status: 1, output: expect.stringContaining("already made") });
    expect(await db.user.count()).toBe(0);
  });
  it("refuses when an admin already exists", async () => {
    await makeUser("owner@pakka.test", "ADMIN");
    expect(await bootstrap()).toMatchObject({ status: 1, output: expect.stringContaining("Nothing was changed") });
    expect(await admins()).toBe(1);
    expect(await db.auditLog.count()).toBe(0);
  });
  it("does not promote an account that exists, or change its password", async () => {
    await register("owner@pakka.test");
    const before = await db.user.findUniqueOrThrow({ where: { email: "owner@pakka.test" } });
    expect(await bootstrap()).toMatchObject({ status: 0 });
    expect(await admins()).toBe(1);
    expect(await db.user.findUniqueOrThrow({ where: { email: "owner@pakka.test" } })).toEqual(before);
  });
  it("makes one admin when two runs race", async () => {
    writeFileSync(path.join(folder, ".env"), "");
    const runs = await Promise.all(["one", "two", "three"].map((name) => bootstrap(null, { ADMIN_BOOTSTRAP_USERNAME: `admin.${name}`, ADMIN_BOOTSTRAP_PASSWORD: SECRET })));
    expect(runs.map((run) => run.status).sort()).toEqual([0, 1, 1]);
    expect(await admins()).toBe(1);
  });
  it.each([
    ["blank values", '""', '""', "Set ADMIN_BOOTSTRAP_USERNAME and ADMIN_BOOTSTRAP_PASSWORD"], ["an email address as the username", "owner@pakka.test", `"${SECRET}"`, "ADMIN_BOOTSTRAP_USERNAME: Use 4 to 32 letters"],
    ["a short password", USERNAME, "thirteen-char", "ADMIN_BOOTSTRAP_PASSWORD: Use at least 14 characters"],
  ])("refuses %s and leaves .env alone", async (_, username, password, message) => {
    const file = lines(username, password);
    expect(await bootstrap(file)).toMatchObject({ status: 1, output: expect.stringContaining(message) });
    expect(envFile()).toBe(file);
    expect(await db.user.count()).toBe(0);
  });
  it("names the host's settings when the values came from there", async () => {
    const byHost = await bootstrap("OTHER=1\n", { ADMIN_BOOTSTRAP_USERNAME: USERNAME, ADMIN_BOOTSTRAP_PASSWORD: SECRET });
    expect(byHost).toMatchObject({ status: 0, output: expect.stringContaining("from your host's settings") });
    expect(envFile()).toBe("OTHER=1\n");
  });
  it.each([
    ["with every symbol, in single quotes", "'Aa1!@$%^&*()-_=+[]{};:,.<>/?|~ \u00e9\u20b9#\\\"`'", "Aa1!@$%^&*()-_=+[]{};:,.<>/?|~ \u00e9\u20b9#\\\"`"],
    ["without quotes", "abcdefgh$1234567  ", "abcdefgh$1234567"],
  ])("saves a password %s exactly as written", async (_, written, meant) => {
    expect(await bootstrap(lines(USERNAME, written))).toMatchObject({ status: 0 });
    expect((await logInAsAdmin(USERNAME, meant)).status).toBe(200);
  });
  // .env reads each of these as a different password. Saving that one would lock the admin out.
  it.each([
    ["a # outside quotes", "abcdefghijklmnop#qrs"], ["a # after a space", "abcdefghijklmnop #qrs"], ["quotes inside quotes", `"'abcdefghijklmnop'"`], ["the same quote inside", '"abcdefghijklmnop"qr"'],
    ["a backslash n in double quotes", '"abcdefgh\\nijklmnop"'], ["a note after it", "'abcdefghijklmnop' # mine"], ["two lines", '"a password on\ntwo separate lines"'],
  ])("refuses a password with %s, without showing it", async (_, written) => {
    const file = lines(USERNAME, written);
    const { status, output } = await bootstrap(file);
    expect([status, output]).toEqual([1, expect.stringContaining("would not be saved the way it is written")]);
    expect(output).not.toMatch(/abcdefgh|separate/);
    expect(envFile()).toBe(file);
    expect([await db.user.count(), await db.auditLog.count()]).toEqual([0, 0]);
  });
  it("never prints a secret when the database refuses it", async () => {
    const good = new URL(process.env.DATABASE_URL!);
    const { status, output } = await bootstrap(undefined, { DATABASE_URL: good.href.replace(good.password, "wrong-password-7731") });
    expect(status).toBe(1);
    for (const secret of [USERNAME, SECRET, good.password, "wrong-password-7731", good.hostname]) expect(output).not.toContain(secret);
  });
});

describe("npm run admin:password", () => {
  const EMAIL = "admin@pakka.test";
  const NEW = "a new # 'pass' \"phrase\" \\n \u00e9";
  const logIn = (password: string, client = new TestClient()) => client.call(login, { body: { email: EMAIL, password } });

  const reset = (answers: string[], options = {}) => runInTerminal("scripts/admin-password.mjs", answers, options);
  async function makeAdmin() {
    await register(EMAIL);
    return db.user.update({ where: { email: EMAIL }, data: { role: "ADMIN" } });
  }

  it("changes only the password, signs out old sessions, logs it and shows nothing", async () => {
    const before = await makeAdmin();
    await db.auditLog.create({ data: { action: "admin.bootstrap", targetType: "User", targetId: before.id } });
    const client = new TestClient();
    await logIn(PASSWORD, client);
    const history = await db.auditLog.findMany({ orderBy: { createdAt: "asc" } });
    const old = await db.user.findUniqueOrThrow({ where: { email: EMAIL } });

    const { status, output } = await reset([` ${EMAIL.toUpperCase()} `, NEW, NEW]);
    expect([status, output]).toEqual([0, expect.stringContaining("The new password is saved")]);
    for (const secret of [NEW, "phrase", new URL(process.env.DATABASE_URL!).password]) expect(output).not.toContain(secret);

    const after = await db.user.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(after).toEqual({ ...old, passwordHash: expect.stringMatching(/^scrypt\$15\$8\$3\$/), updatedAt: expect.any(Date) });
    expect(after.passwordHash).not.toBe(old.passwordHash);
    const log = await db.auditLog.findMany({ orderBy: { createdAt: "asc" } });
    expect(log.slice(0, -1)).toEqual(history);
    expect(log.at(-1)).toMatchObject({ action: "admin.password.reset_from_server", targetId: before.id, metadata: null });
    expect((await client.call(list)).status).toBe(401);
    expect((await logIn(NEW)).status).toBe(200);
    expect((await logIn(PASSWORD)).status).toBe(401);
  });
  it("finds an admin by username too, and keeps the username", async () => {
    await makeAdmin();
    await db.user.updateMany({ data: { adminUsername: "asha.desk" } });
    expect(await reset([" Asha.Desk ", NEW, NEW])).toMatchObject({ status: 0, output: expect.stringContaining("at your admin address with the username") });
    expect((await logInAsAdmin("asha.desk", NEW)).status).toBe(200);
    expect((await logInAsAdmin("asha.desk", PASSWORD)).status).toBe(401);
    expect((await logIn(NEW)).status).toBe(401);
  });
  it.each([
    ["two different passwords", [EMAIL, NEW, `${NEW}x`], "are different"], ["a short password", [EMAIL, "thirteen char"], "not 14 to 128"], ["a long password", [EMAIL, "x".repeat(129)], "not 14 to 128"],
    ["an unknown address", ["nobody@pakka.test"], "No active admin"], ["an ordinary account", ["user@pakka.test"], "No active admin"], ["Ctrl+C at the password", [EMAIL, "\u0003"], "Cancelled"],
  ])("changes nothing after %s", async (_, answers, message) => {
    await makeAdmin();
    await register("user@pakka.test");
    const before = [await db.user.findMany({ orderBy: { id: "asc" } }), await db.session.count(), await db.auditLog.count()];
    const { status, output } = await reset(answers);
    expect([status, output]).toEqual([1, expect.stringContaining(message)]);
    expect([await db.user.findMany({ orderBy: { id: "asc" } }), await db.session.count(), await db.auditLog.count()]).toEqual(before);
  });
  it("refuses a suspended admin, a piped password and a password on the command line", async () => {
    await makeAdmin();
    expect(await reset([], { tty: false })).toMatchObject({ status: 1, output: expect.stringContaining("in a terminal window") });
    const typed = await reset([], { args: [EMAIL, NEW] });
    expect(typed).toMatchObject({ status: 1, output: expect.stringContaining("nothing after it") });
    expect(typed.output).not.toContain("phrase");
    await db.user.updateMany({ data: { status: "SUSPENDED" } });
    expect(await reset([EMAIL])).toMatchObject({ status: 1, output: expect.stringContaining("No active admin") });
    expect((await logIn(PASSWORD)).status).toBe(403);
  });
});
