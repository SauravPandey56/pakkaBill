import { expect, test } from "@playwright/test";
import { readPdf } from "../setup/pdf";
import { gstinFor } from "../setup/fixtures";
import { createInvoice, downloadBytes, signIn, watchForErrors } from "./helpers";

const WATERMARK = "Made with PakkaBill Free";

test("save a business profile, make an invoice, download it and edit it", async ({ page, context }) => {
  const errors = watchForErrors(page);
  await signIn(context);
  await page.goto("/dashboard/business");
  await page.getByLabel("Business name").fill("Rao Traders");
  await page.getByLabel("GSTIN").fill(gstinFor("27").toLowerCase());
  await expect(page.getByLabel("State")).toHaveValue("27");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Saved. New invoices will start with these details.")).toBeVisible();

  await page.getByRole("link", { name: "New invoice" }).click();
  await expect(page.getByLabel("Invoice number")).toHaveValue("INV-0001");
  await page.getByRole("button", { name: "Save invoice" }).click();
  await expect(page.getByText("They are marked in red.")).toBeVisible();
  await expect(page.getByLabel("Customer name")).toBeFocused();

  await page.getByLabel("Customer name").fill("Mehta Stores");
  await page.getByLabel("Item 1", { exact: true }).fill("Steel shelf");
  await page.getByLabel("Quantity").fill("2");
  await page.getByLabel("Price (₹)").fill("1500");
  const preview = page.getByRole("region", { name: "Preview" });
  await expect(preview).toContainText("₹3,540.00");
  await expect(preview).toContainText("CGST");
  await page.getByLabel("Place of supply").selectOption("24");
  await expect(preview).toContainText("IGST");
  await expect(preview).toContainText("Rupees Three Thousand Five Hundred Forty Only");

  await page.getByRole("button", { name: "Save invoice" }).click();
  await expect(page.getByRole("heading", { name: "Invoice INV-0001" })).toBeVisible();
  // The sidebar and the phone bar both hold the count, and one of them is hidden.
  const left = page.getByText("4 left").filter({ visible: true });
  await expect(left).toBeVisible();

  const first = await downloadBytes(page, () => page.getByRole("button", { name: "Download PDF" }).click());
  expect(first.name).toBe("invoice-INV-0001.pdf");
  const pdf = await readPdf(first.bytes);
  expect(pdf.text).toContain("₹3,540.00");
  expect(pdf.text).toContain(WATERMARK);

  await page.getByRole("button", { name: "Add item" }).click();
  await page.getByLabel("Item 2", { exact: true }).fill("Delivery");
  await page.getByLabel("Price (₹)").nth(1).fill("100");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Changes saved.")).toBeVisible();
  await page.reload();
  await expect(preview).toContainText("₹3,658.00");
  await expect(left).toBeVisible();
  expect(errors).toEqual([]);
});

test("the sixth free invoice is refused in the page and by the server", async ({ page, context }) => {
  await signIn(context);
  for (let i = 1; i <= 5; i++) await createInvoice(context, { number: `INV-000${i}` });
  await page.goto("/dashboard/invoices/new");
  await expect(page.getByText("You have used every free invoice for this month.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save invoice" })).toBeDisabled();
  const direct = await page.evaluate(async (body) => (await fetch("/api/invoices", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, body })).status,
    JSON.stringify({ ...(await import("../setup/fixtures")).invoiceBody({ number: "INV-0006" }), plan: "PREMIUM" }));
  expect(direct).toBe(403);
});

test("a new number on an issued invoice uses a free one, and other edits do not", async ({ page, context }) => {
  await signIn(context);
  const id = await createInvoice(context, { number: "INV-0001" });
  for (let i = 2; i <= 4; i++) await createInvoice(context, { number: `INV-000${i}` });
  const left = (count: number) => page.getByText(`${count} left`, { exact: true }).filter({ visible: true });
  await page.goto(`/dashboard/invoices/${id}`);
  await expect(left(1)).toBeVisible();
  await page.getByLabel("Notes").fill("Fragile");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Changes saved.")).toBeVisible();
  await expect(left(1)).toBeVisible();

  await page.getByLabel("Invoice number").fill("INV-0008");
  await expect(page.getByText("A new number counts as a new invoice. You have 1 left this month.")).toBeVisible();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("heading", { name: "Invoice INV-0008" })).toBeVisible();
  await expect(left(0)).toBeVisible();

  await page.getByLabel("Invoice number").fill("INV-0009");
  await expect(page.getByText("You have none left this month, so go back to INV-0008 to save.")).toBeVisible();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText(/you have used all 5 free ones for this month/)).toBeVisible();
  await expect(page.getByLabel("Invoice number")).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Invoice number").fill("INV-0008");
  await page.getByLabel("Notes").fill("Handle with care");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Changes saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Invoice number")).toHaveValue("INV-0008");
  await expect(page.getByLabel("Notes")).toHaveValue("Handle with care");
});

test("search, filter, mark paid and delete", async ({ page, context }) => {
  await signIn(context);
  await createInvoice(context, { number: "A-1", customer: { name: "Green Leaf Cafe" }, dueDate: "2026-12-11" });
  await createInvoice(context, { number: "A-2", customer: { name: "Kaveri Constructions" }, dueDate: "" });
  await page.goto("/dashboard/invoices");
  await expect(page.getByRole("row", { name: /A-1/ })).toContainText("Overdue");
  await page.getByLabel("Search").fill("kaveri");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByRole("row", { name: /A-1/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Mark paid A-2" }).click();
  await expect(page.getByRole("row", { name: /A-2/ })).toContainText("Paid");
  await page.getByLabel("Search").fill("nobody");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByRole("heading", { name: "Nothing matches" })).toBeVisible();
  await page.getByRole("link", { name: "Show all invoices" }).click();

  await page.getByRole("link", { name: "A-2" }).click();
  await page.getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete invoice" }).click();
  await expect(page).toHaveURL("/dashboard/invoices");
  await expect(page.getByRole("row", { name: /A-2/ })).toHaveCount(0);
  await expect(page.getByText("3 left").filter({ visible: true })).toBeVisible();
});

test("another account's invoice is not found", async ({ browser }) => {
  const [owner, stranger] = [await browser.newContext(), await browser.newContext()];
  await signIn(owner);
  await signIn(stranger);
  const id = await createInvoice(owner);
  const page = await stranger.newPage();
  await page.goto(`/dashboard/invoices/${id}`);
  await expect(page.getByRole("heading", { name: "Torn out" })).toBeVisible();
  expect((await stranger.request.get(`/api/invoices/${id}/pdf`)).status()).toBe(404);
  await Promise.all([owner.close(), stranger.close()]);
});

test("print opens the same PDF in a hidden frame", async ({ page, context }) => {
  await signIn(context);
  const id = await createInvoice(context);
  await page.goto(`/dashboard/invoices/${id}`);
  await page.getByLabel("Copies in the PDF").selectOption("3");
  const [response] = await Promise.all([page.waitForResponse(/\/pdf\?inline=1&copies=3/), page.getByRole("button", { name: "Print" }).click()]);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-disposition"]).toContain("inline");
});
