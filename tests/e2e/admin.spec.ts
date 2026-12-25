import { execFileSync, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { ADMIN_PATH, ADMIN_ROUTE_SECRET, APP_URL, DATABASE_URL, FIRST_ADMIN } from "./environment";
import { codeFor, query, signIn, watchForErrors } from "./helpers";

const SECTIONS = ["", "/users", "/payments", "/subscriptions", "/audit"];
const WRONG_PATH = `/admin/${"x".repeat(ADMIN_ROUTE_SECRET.length)}`;
const LOGIN_PATH = `${ADMIN_PATH}/login`;
const PASSWORD = "a long pass phrase";
const ADMIN_DATA = /@pakka\.test|Monthly recurring revenue|Total users|Razorpay ID/;

/** What a 404 page says, without the parts that differ on every request. */
const fingerprint = async (page: Page, path: string) => {
  const response = await page.goto(path);
  return { status: response!.status(), title: await page.title(), text: await page.locator("body").innerText() };
};

/** Fills in the admin login form that is on the screen. */
async function logInAsAdmin(page: Page, username: string, password: string) {
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

/** Signs up in the browser like any customer. */
async function signUp(page: Page) {
  const email = `user-${randomUUID().slice(0, 8)}@pakka.test`;
  await page.goto("/register");
  await page.getByLabel("Your name").fill("Asha Rao");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Send me a code" }).click();
  await page.getByLabel("6-digit code").fill(await codeFor(email));
  await page.getByRole("button", { name: "Confirm and continue" }).click();
  await expect(page).toHaveURL("/dashboard");
  return email;
}

/** Fills in the customers' login form that is on the screen. */
async function logIn(page: Page, email: string, password: string) {
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

test("a visitor is asked to log in at the secret address and gets a 404 at any other", async ({ page, request }) => {
  for (const path of ["/admin", WRONG_PATH].flatMap((base) => [...SECTIONS, "/login"].map((section) => base + section))) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(404);
    expect(await response.text(), path).not.toMatch(ADMIN_DATA);
  }
  for (const section of SECTIONS) {
    const response = await request.get(ADMIN_PATH + section, { maxRedirects: 0 });
    expect([response.status(), response.headers().location], section).toEqual([307, LOGIN_PATH]);
    expect(await response.text(), section).not.toMatch(ADMIN_DATA);
    const data = await (await request.get(ADMIN_PATH + section, { headers: { RSC: "1" }, maxRedirects: 0 })).text();
    expect(data, section).not.toMatch(ADMIN_DATA);
  }
  // The login page they land on shows a form and nothing about the admin area. No link in it carries the secret away.
  await page.goto(ADMIN_PATH);
  await expect(page).toHaveURL(LOGIN_PATH);
  await expect(page.getByRole("heading", { level: 1, name: "Admin login" })).toBeVisible();
  expect(await page.content()).not.toMatch(ADMIN_DATA);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  for (const link of await page.locator("a[href]").all()) expect(await link.getAttribute("href")).not.toContain(ADMIN_ROUTE_SECRET);
  for (const width of [320, 768, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${width} pixels`).toBeLessThanOrEqual(0);
  }
});

test("the address is not enough: the admin login wants the right username and password", async ({ page, context }) => {
  await page.goto(LOGIN_PATH);
  const refused = page.getByText("The username or password is not right.");
  await logInAsAdmin(page, FIRST_ADMIN.username, "not the password at all");
  await expect(refused).toBeVisible();
  await logInAsAdmin(page, "nobody.here", FIRST_ADMIN.password);
  await expect(refused).toBeVisible();
  await logInAsAdmin(page, "someone@pakka.test", FIRST_ADMIN.password);
  await expect(page.getByLabel("Username")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Username")).toBeFocused();
  // The right login with a wrong address is refused too, and leaves no session either.
  const answer = await context.request.post("/api/auth/admin", { headers: { origin: APP_URL }, data: { key: "x".repeat(ADMIN_ROUTE_SECRET.length), ...FIRST_ADMIN } });
  expect(answer.status()).toBe(404);
  expect((await context.cookies()).map((cookie) => cookie.name)).not.toContain("pb_session");
  await expect(page).toHaveURL(LOGIN_PATH);
});

test("opening the secret address leads an admin through login to the dashboard, also when the session has run out", async ({ page, context }) => {
  const errors = watchForErrors(page);
  await page.goto(ADMIN_PATH);
  // A new page, so that nothing loaded before the login, such as analytics, still runs here (PB-31).
  await page.evaluate(() => Object.assign(window, { loadedBeforeLogin: true }));
  await logInAsAdmin(page, FIRST_ADMIN.username, FIRST_ADMIN.password);
  await expect(page).toHaveURL(ADMIN_PATH);
  await expect(page.getByText("Monthly recurring revenue")).toBeVisible();
  expect(await page.evaluate(() => "loadedBeforeLogin" in window)).toBe(false);
  // Someone who is logged in has no use for the form.
  await page.goto(LOGIN_PATH);
  await expect(page).toHaveURL(ADMIN_PATH);

  const token = (await context.cookies()).find((cookie) => cookie.name === "pb_session")!.value;
  await query(`UPDATE "Session" SET "expiresAt" = now() - interval '1 second' WHERE "tokenHash" = $1`, [createHash("sha256").update(token).digest("hex")]);
  await page.goto(`${ADMIN_PATH}/users`);
  await logInAsAdmin(page, FIRST_ADMIN.username, FIRST_ADMIN.password);
  await expect(page).toHaveURL(ADMIN_PATH);
  expect(errors).toEqual([]);
});

test("an ordinary account cannot log in at the secret address, and gets no admin access after logging in elsewhere", async ({ page }) => {
  const email = await signUp(page);
  await page.context().clearCookies();
  await page.goto(ADMIN_PATH);
  await logInAsAdmin(page, email, PASSWORD);
  await expect(page.getByLabel("Username")).toHaveAttribute("aria-invalid", "true");
  await expect(page).toHaveURL(LOGIN_PATH);

  await page.goto("/login");
  await logIn(page, email, PASSWORD);
  await expect(page).toHaveURL("/dashboard");
  expect(await page.content()).not.toContain(ADMIN_ROUTE_SECRET);
  for (const path of [ADMIN_PATH, LOGIN_PATH]) {
    expect((await page.goto(path))!.status(), path).toBe(404);
    expect(await page.content(), path).not.toMatch(ADMIN_DATA);
  }
});

test("the admin area opens only for an admin at the secret address", async ({ browser }) => {
  for (const account of [{}, { premium: true }]) {
    const context = await browser.newContext();
    await signIn(context, account);
    for (const path of ["/admin", WRONG_PATH, ADMIN_PATH].flatMap((base) => SECTIONS.map((section) => base + section))) {
      const response = await context.request.get(path);
      expect(response.status(), path).toBe(404);
      expect(await response.text(), path).not.toMatch(ADMIN_DATA);
      // The second request is the one the router makes for page data. It answers 200 and carries the 404 inside.
      const data = await (await context.request.get(path, { headers: { RSC: "1" } })).text();
      // Bare /admin has no page at all, so there the router names its general not-found page.
      expect(data.includes(path === "/admin" ? "/_not-found" : "NEXT_HTTP_ERROR_FALLBACK;404"), path).toBe(true);
      expect(data, path).not.toMatch(ADMIN_DATA);
    }
    // To someone who is not an admin, the right address looks no different from a wrong one.
    const page = await context.newPage();
    for (const section of [...SECTIONS, "/login"]) expect(await fingerprint(page, ADMIN_PATH + section)).toEqual(await fingerprint(page, WRONG_PATH + section));
    await page.goto("/dashboard");
    await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);
    const headers = { origin: APP_URL };
    expect((await context.request.patch("/api/admin/users/anyone", { headers, data: { action: "set_role", role: "ADMIN", username: "mallory.desk" } })).status()).toBe(403);
    expect((await context.request.post("/api/admin/subscriptions/anything/sync", { headers })).status()).toBe(403);
    await context.close();
  }
  // An admin gets the data from the same two requests, so the checks above cannot pass by accident,
  // and gets nothing from the old fixed address or a wrong one.
  const admin = await browser.newContext();
  await signIn(admin, { admin: true });
  for (const headers of [undefined, { RSC: "1" }]) expect(await (await admin.request.get(ADMIN_PATH, { headers: headers ?? {} })).text()).toMatch(ADMIN_DATA);
  for (const path of ["/admin", "/admin/users", WRONG_PATH, `${WRONG_PATH}/users`]) {
    const response = await admin.request.get(path);
    expect(response.status(), path).toBe(404);
    expect(await response.text(), path).not.toMatch(ADMIN_DATA);
  }
  await admin.close();
});

test("visitors can neither use the admin API nor find the address", async ({ browser }) => {
  const context = await browser.newContext();
  const headers = { origin: APP_URL };
  expect((await context.request.patch("/api/admin/users/anyone", { headers, data: { action: "set_role", role: "ADMIN", username: "mallory.desk" } })).status()).toBe(401);
  expect((await context.request.post("/api/admin/subscriptions/anything/sync", { headers })).status()).toBe(401);
  // Only the pages at the secret address itself know it.
  for (const path of ["/", "/login", "/login?next=%2Fadmin", "/register", "/forgot-password", "/contact", "/pricing", "/robots.txt", "/sitemap.xml", "/admin", "/admin/login", `${WRONG_PATH}/login`]) expect(await (await context.request.get(path)).text(), path).not.toContain(ADMIN_ROUTE_SECRET);
  await signIn(context);
  for (const path of ["/dashboard", "/dashboard/settings"]) expect(await (await context.request.get(path)).text(), path).not.toContain(ADMIN_ROUTE_SECRET);
  await context.close();

  // Everything the browser can download, straight from the build.
  const files = readdirSync(".next/static", { recursive: true, encoding: "utf8" }).filter((file) => /\.(js|css|map|json)$/.test(file));
  expect(files.length).toBeGreaterThan(20);
  for (const file of files) expect(readFileSync(`.next/static/${file}`, "utf8"), file).not.toMatch(new RegExp(`ADMIN_ROUTE_SECRET|ADMIN_BOOTSTRAP|${ADMIN_ROUTE_SECRET}|first\\.admin`));
});

test("the bootstrapped admin logs in, finds the area from the menu and is locked out after logging out", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto(ADMIN_PATH);
  await logInAsAdmin(page, FIRST_ADMIN.username, FIRST_ADMIN.password);
  await expect(page).toHaveURL(ADMIN_PATH);
  // This admin has no email address: the pages show the username, never the stand-in.
  await page.goto("/dashboard/settings");
  await expect(page.getByText("This account has no email address.")).toBeVisible();
  await expect(page.getByText("so Google cannot be used")).toBeVisible();
  expect(await page.locator("body").innerText()).not.toContain("admin.invalid");
  await page.goto("/dashboard");
  // A full page load, so no script from an earlier page, such as analytics, is still running in the admin area.
  await page.evaluate(() => { Object.assign(window, { earlierPage: true }); });
  await page.getByRole("navigation", { name: "Dashboard" }).getByRole("link", { name: "Admin" }).click();
  await expect(page).toHaveURL(ADMIN_PATH);
  expect(await page.evaluate(() => "earlierPage" in window)).toBe(false);
  await expect(page.getByText("Monthly recurring revenue")).toBeVisible();
  for (const [link, heading] of [["Users", "Users"], ["Subscriptions", "Subscriptions"], ["Payments", "Payments"], ["Audit log", "Audit log"]] as const) {
    await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: link }).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    expect(new URL(page.url()).pathname.startsWith(`${ADMIN_PATH}/`)).toBe(true);
  }
  await expect(page.getByRole("row", { name: /admin\.login/ }).first()).toBeVisible();
  expect(errors).toEqual([]);

  await page.getByRole("button", { name: /Account menu/ }).click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL("/");
  await page.goto(ADMIN_PATH);
  await expect(page).toHaveURL(LOGIN_PATH);
});

test("the bootstrap cannot be used a second time", async ({ page }) => {
  const second = { ADMIN_BOOTSTRAP_USERNAME: "second.admin", ADMIN_BOOTSTRAP_PASSWORD: "another long pass phrase" };
  const run = spawnSync(process.execPath, [path.resolve("scripts/bootstrap-admin.mjs")], { cwd: tmpdir(), encoding: "utf8", env: { ...process.env, DATABASE_URL, ...second } });
  expect([run.status, run.stderr]).toEqual([1, expect.stringContaining("already made")]);
  await page.goto(ADMIN_PATH);
  await logInAsAdmin(page, second.ADMIN_BOOTSTRAP_USERNAME, second.ADMIN_BOOTSTRAP_PASSWORD);
  await expect(page.getByText("The username or password is not right.")).toBeVisible();
});

test("a further admin can be made from the server: sign up, run the command, log in", async ({ page }) => {
  const email = await signUp(page);
  const username = `owner-${randomUUID().slice(0, 8)}`;
  expect((await page.goto(ADMIN_PATH))!.status()).toBe(404);

  execFileSync(process.execPath, ["scripts/grant-admin.mjs", email, username], { env: { ...process.env, DATABASE_URL } });
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
  // The email stops working the moment there is a username.
  await logIn(page, email, PASSWORD);
  await expect(page.getByText("The email or password is not right.")).toBeVisible();
  await page.goto(ADMIN_PATH);
  await logInAsAdmin(page, username, PASSWORD);
  await expect(page).toHaveURL(ADMIN_PATH);
  await expect(page.getByText("Monthly recurring revenue")).toBeVisible();
});

test("an admin makes another one in the admin area and chooses the username, who then logs in with it", async ({ browser }) => {
  const [bossContext, otherContext] = [await browser.newContext(), await browser.newContext()];
  const other = await otherContext.newPage();
  const email = await signUp(other);
  await signIn(bossContext, { admin: true });
  const boss = await bossContext.newPage();
  const errors = watchForErrors(boss);
  await boss.goto(`${ADMIN_PATH}/users?search=${encodeURIComponent(email)}`);
  const row = boss.getByRole("row", { name: new RegExp(email) });
  await row.getByRole("button", { name: /^Manage/ }).click();
  await boss.getByRole("button", { name: "Make admin" }).click();
  const dialog = boss.getByRole("dialog", { name: /^Make .* an admin\?$/ });
  const username = `desk-${randomUUID().slice(0, 8)}`;
  for (const refused of [email, FIRST_ADMIN.username]) {
    await dialog.getByLabel("Admin username").fill(refused);
    await dialog.getByRole("button", { name: "Make admin" }).click();
    await expect(dialog.getByLabel("Admin username")).toHaveAttribute("aria-invalid", "true");
  }
  // The browser reports both refusals itself. Nothing else may go wrong.
  expect(errors.splice(0).filter((text) => !/status of (422|409)/.test(text))).toEqual([]);
  await dialog.getByLabel("Admin username").fill(username);
  await boss.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(row).toContainText("Admin");
  expect(errors).toEqual([]);

  await other.goto("/dashboard");
  await expect(other).toHaveURL(/\/login/);
  await other.goto(ADMIN_PATH);
  await logInAsAdmin(other, username, PASSWORD);
  await expect(other).toHaveURL(ADMIN_PATH);
  await Promise.all([bossContext.close(), otherContext.close()]);
});

test("an admin finds a user and suspends them, which signs them out", async ({ browser }) => {
  const [adminContext, userContext] = [await browser.newContext(), await browser.newContext()];
  await signIn(adminContext, { admin: true });
  const user = await signIn(userContext, { premium: true });
  const admin = await adminContext.newPage();
  await admin.goto(ADMIN_PATH);
  await expect(admin.getByText("Monthly recurring revenue")).toBeVisible();
  await admin.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Users" }).click();
  await admin.getByLabel("Search").fill(user.email);
  await admin.getByRole("button", { name: "Apply" }).click();
  const row = admin.getByRole("row", { name: new RegExp(user.email) });
  await expect(row).toContainText("Premium");
  await row.getByRole("button", { name: /^Manage/ }).click();
  await admin.getByRole("button", { name: "Suspend" }).click();
  await admin.getByRole("dialog").getByRole("button", { name: "Suspend account" }).click();
  await expect(row).toContainText("Suspended");

  const page = await userContext.newPage();
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/login/);
  await admin.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Audit log" }).click();
  await expect(admin.getByRole("row", { name: new RegExp(user.id) })).toContainText("admin.user.suspend");
  await Promise.all([adminContext.close(), userContext.close()]);
});
