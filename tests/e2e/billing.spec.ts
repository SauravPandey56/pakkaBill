import { readdir } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { readPdf } from "../setup/pdf";
import { CONTROL_URL } from "./environment";
import { createInvoice, query, signIn, watchForErrors } from "./helpers";

const WATERMARK = "Made with PakkaBill Free";

/** Stands in for Razorpay's payment window. The server still talks to its own stand-in for the API. */
async function stubCheckout(page: Page, pay: (subscriptionId: string) => Promise<{ paymentId: string; signature: string } | null>) {
  await page.exposeFunction("payInTest", pay);
  await page.route("https://checkout.razorpay.com/v1/checkout.js", (route) => route.fulfill({
    contentType: "text/javascript",
    body: `window.Razorpay = class { constructor(o) { this.o = o; } on() {} async open() {
      const paid = await window.payInTest(this.o.subscription_id);
      paid ? this.o.handler({ razorpay_payment_id: paid.paymentId, razorpay_subscription_id: this.o.subscription_id, razorpay_signature: paid.signature }) : this.o.modal.ondismiss();
    } };`,
  }));
}
const charge = async (subscriptionId: string, status = "captured") => (await (await fetch(`${CONTROL_URL}/${subscriptionId}?status=${status}`)).json()) as { paymentId: string; signature: string };

test("pay, get Premium, lose the watermark, then cancel", async ({ page, context }) => {
  const errors = watchForErrors(page);
  await signIn(context);
  const id = await createInvoice(context);
  expect((await readPdf(await (await context.request.get(`/api/invoices/${id}/pdf`)).body())).text).toContain(WATERMARK);

  await stubCheckout(page, (subscriptionId) => charge(subscriptionId));
  await page.goto("/dashboard/billing");
  await page.getByRole("button", { name: "Get Premium for ₹249 a month" }).click();
  await expect(page.getByRole("heading", { name: "You are on Premium" })).toBeVisible();
  await expect(page.getByRole("row", { name: /Paid/ })).toContainText("₹249.00");
  expect((await readPdf(await (await context.request.get(`/api/invoices/${id}/pdf`)).body())).text).not.toContain(WATERMARK);

  await page.getByRole("button", { name: "Cancel Premium" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel Premium" }).click();
  await expect(page.getByText("You will not be charged again.").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "You are on Premium" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("a part refund keeps Premium, a full one ends it and says so", async ({ page, context }) => {
  const errors = watchForErrors(page);
  const { email } = await signIn(context);
  const id = await createInvoice(context);
  const pdfText = async () => (await readPdf(await (await context.request.get(`/api/invoices/${id}/pdf`)).body())).text;
  let paymentId = "";
  await stubCheckout(page, async (subscriptionId) => { const paid = await charge(subscriptionId); paymentId = paid.paymentId; return paid; });
  await page.goto("/dashboard/billing");
  await page.getByRole("button", { name: "Get Premium for ₹249 a month" }).click();
  await expect(page.getByRole("heading", { name: "You are on Premium" })).toBeVisible();

  expect(await (await fetch(`${CONTROL_URL}/refund/${paymentId}?amount=10000`)).json()).toEqual({ outcome: "processed" });
  await page.reload();
  await expect(page.getByRole("heading", { name: "You are on Premium" })).toBeVisible();
  await expect(page.getByRole("row", { name: /Paid/ })).toContainText("₹100.00 refunded");
  expect(await pdfText()).not.toContain(WATERMARK);

  expect(await (await fetch(`${CONTROL_URL}/refund/${paymentId}?amount=14900`)).json()).toEqual({ outcome: "processed" });
  await page.reload();
  await expect(page.getByRole("heading", { name: "You are on Free" })).toBeVisible();
  await expect(page.getByText("Your payment of ₹249.00 was refunded in full on")).toBeVisible();
  await expect(page.getByRole("row", { name: /Refunded/ })).toContainText("In full");
  expect(await pdfText()).toContain(WATERMARK);
  await page.screenshot({ path: "test-results/refund-billing.png", fullPage: true });
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.screenshot({ path: "test-results/refund-billing-phone.png", fullPage: true });
  await page.goto("/dashboard");
  await expect(page.getByText("when your payment was refunded in full.")).toBeVisible();
  await page.goto(`/dashboard/invoices/${id}`);
  await expect(page.getByRole("textbox", { name: "Invoice number" })).toHaveValue(/./);
  await page.goto("/refunds");
  await page.screenshot({ path: "test-results/refund-policy-phone.png", fullPage: true });
  await expect.poll(async () => (await readdir(".dev-mail")).filter((name) => name.includes(email)).length).toBeGreaterThanOrEqual(2);
  expect(errors).toEqual([]);
});

test("a forged signature, a failed payment and a closed window all leave the account on Free", async ({ page, context }) => {
  const { id } = await signIn(context);
  let attempt = 0;
  await stubCheckout(page, async (subscriptionId) => {
    attempt += 1;
    if (attempt === 1) return { paymentId: "pay_forged00000001", signature: "a".repeat(64) };
    if (attempt === 2) return charge(subscriptionId, "failed");
    return null;
  });
  await page.goto("/dashboard/billing");
  const pay = page.getByRole("button", { name: "Get Premium for ₹249 a month" });
  await pay.click();
  await expect(page.getByText("We could not verify this payment.")).toBeVisible();
  await pay.click();
  await expect(page.getByText("Your bank is still confirming the payment.")).toBeVisible();
  await pay.click();
  await expect(page.getByText("You closed the payment window.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "You are on Free" })).toBeVisible();
  const [row] = await query<{ paid: string }>(`SELECT count(*) AS paid FROM "Subscription" WHERE "userId" = $1 AND "currentPeriodEnd" IS NOT NULL`, [id]);
  expect(row!.paid).toBe("0");
});

test("Premium templates open up with the plan", async ({ page, context }) => {
  await signIn(context, { premium: true });
  await page.goto("/dashboard/invoices/new");
  await page.locator("label", { hasText: "Ledger" }).click();
  await expect(page.getByRole("radio", { name: /Ledger/ })).toBeChecked();
  await expect(page.getByRole("region", { name: "Preview" }).locator("[data-table=grid]")).toBeVisible();
  await expect(page.getByRole("region", { name: "Preview" })).not.toContainText(WATERMARK);
});
