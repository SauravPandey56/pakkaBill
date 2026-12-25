import { expect, test } from "@playwright/test";
import { APP_URL } from "./environment";
import { codeFor, signIn } from "./helpers";

test("sign up with an emailed code, sign out, reset the password and sign in again", async ({ page }) => {
  const email = `signup-${Date.now()}@pakka.test`;
  await page.goto("/register");
  await page.getByRole("button", { name: "Send me a code" }).click();
  await expect(page.getByText("Enter your name")).toBeVisible();
  await expect(page.getByLabel("Your name")).toBeFocused();

  await page.getByLabel("Your name").fill("Asha Rao");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("first long phrase");
  await page.getByRole("button", { name: "Send me a code" }).click();
  const code = page.getByLabel("6-digit code");
  await code.fill("000000");
  await page.getByRole("button", { name: "Confirm and continue" }).click();
  await expect(code).toHaveAttribute("aria-invalid", "true");
  await code.fill(await codeFor(email));
  await page.getByRole("button", { name: "Confirm and continue" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await expect(page.getByText("5 of 5 free invoices left")).toBeVisible();

  await page.getByRole("button", { name: /Account menu/ }).click();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/dashboard");
  await expect(page).toHaveURL("/login?next=%2Fdashboard");

  await page.getByRole("link", { name: "Forgot your password?" }).click();
  await expect(page.getByRole("heading", { name: "Forgot your password?" })).toBeVisible();
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send me a code" }).click();
  await page.getByLabel("6-digit code").fill(await codeFor(email, 2));
  await page.getByLabel("New password", { exact: true }).fill("second long phrase");
  await page.getByRole("button", { name: "Save and log in" }).click();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();

  await page.context().clearCookies();
  await page.goto("/login?next=/dashboard/billing");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("first long phrase");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("The email or password is not right.")).toBeVisible();
  await page.getByLabel("Password", { exact: true }).fill("second long phrase");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("heading", { name: "Billing" })).toBeVisible();
});

test("signed-out visitors and stale sessions are sent to log in", async ({ page, context }) => {
  const response = await context.request.get("/dashboard/invoices?q=mehta", { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(response.headers().location).toContain("/login?next=%2Fdashboard%2Finvoices%3Fq%3Dmehta");
  await context.addCookies([{ name: "pb_session", value: "no-such-session", url: APP_URL }]);
  expect(await (await context.request.get("/dashboard/settings")).text()).not.toContain("Sign out other devices");
  await page.goto("/dashboard/settings");
  await expect(page).toHaveURL("/login?next=%2Fdashboard%2Fsettings");
});

test("a login link cannot send people to another site", async ({ page, context }) => {
  await signIn(context);
  await page.goto("/login?next=https://example.com");
  await expect(page).toHaveURL("/dashboard");
});
