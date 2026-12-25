import { expect, test } from "@playwright/test";
import { gstinFor } from "../setup/fixtures";
import { readPdf } from "../setup/pdf";
import { codeFor, downloadBytes, watchForErrors } from "./helpers";

test("GST calculator adds tax, takes it out and explains bad input", async ({ page }) => {
  await page.goto("/gst-calculator");
  await expect(page.getByText("₹11,800.00").first()).toBeVisible();
  await page.getByText("Take GST out", { exact: true }).click();
  await page.getByLabel("Price with GST (₹)").fill("1,180");
  await expect(page.getByText("₹1,000.00").first()).toBeVisible();
  await page.getByText("Another state", { exact: true }).click();
  await expect(page.getByText("IGST 18%")).toBeVisible();
  await page.getByLabel("Price with GST (₹)").fill("-5");
  await expect(page.getByText("Enter an amount like 1500 or 1500.50")).toBeVisible();
  await expect(page.getByRole("button", { name: "Put this on an invoice" })).toBeDisabled();
});

test("margin, discount and number tools give the right answers", async ({ page }) => {
  await page.goto("/profit-margin-calculator");
  await page.getByText("Cost and margin", { exact: true }).click();
  await page.getByLabel("Cost (₹)").fill("1000");
  await page.getByLabel("Margin you want (%)").fill("30");
  await expect(page.getByText("₹1,428.57").first()).toBeVisible();
  await page.goto("/discount-calculator");
  await page.getByLabel("Original price (₹)").fill("1000");
  await page.getByLabel("Then a second discount (%)").fill("10");
  await expect(page.getByText("₹720.00").first()).toBeVisible();
  await page.goto("/invoice-number-generator");
  await page.getByLabel("For invoices dated").fill("2027-04-01");
  await expect(page.getByText("INV/2027-28/0001").first()).toBeVisible();
  await page.getByLabel("Starts with").fill("BRANCH");
  await expect(page.getByText(/GST allows 16/)).toBeVisible();
});

test("receipt and challan download as watermarked PDFs without an account", async ({ page }) => {
  await page.goto("/receipt-generator");
  await page.getByLabel("Amount received (₹)").fill("5000");
  await page.getByLabel("Received towards").fill("Advance for order 118");
  await page.getByLabel("Customer name").fill("Mehta Stores");
  await page.getByLabel("Business name").fill("Rao Traders");
  await page.getByLabel("State").selectOption("27");
  const receipt = await readPdf((await downloadBytes(page, () => page.getByRole("button", { name: "Download PDF" }).click())).bytes);
  expect(receipt.text).toContain("Rupees Five Thousand Only");
  expect(receipt.text).toContain("Made with PakkaBill Free");

  await page.goto("/delivery-challan-generator");
  await page.getByLabel("Business name").fill("Rao Traders");
  await page.getByLabel("GSTIN", { exact: true }).fill(gstinFor("27"));
  await page.getByLabel("Customer name").fill("Mehta Stores");
  await page.getByLabel("Place of supply").selectOption("27");
  await page.getByLabel("Item 1", { exact: true }).fill("Steel shelf");
  await page.getByLabel("Price (₹)").fill("1500");
  const challan = await readPdf((await downloadBytes(page, () => page.getByRole("button", { name: "Download PDF" }).click())).bytes);
  expect(challan.pages).toHaveLength(3);
});

test("a visitor's quotation survives sign-up and becomes an invoice", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/quotation-generator");
  await page.getByLabel("Business name").fill("Rao Traders");
  await page.getByLabel("GSTIN", { exact: true }).fill(gstinFor("27"));
  await page.getByLabel("Customer name").fill("Surat Textiles");
  await page.getByLabel("Place of supply").selectOption("24");
  await page.getByLabel("Item 1", { exact: true }).fill("Site survey");
  await page.getByLabel("Price (₹)").fill("2500");
  await page.getByRole("button", { name: "Turn into an invoice" }).click();
  await expect(page).toHaveURL("/login?next=%2Fdashboard%2Finvoices%2Fnew%3Ffrom%3Ddraft");

  await page.getByRole("link", { name: "Create an account" }).click();
  const email = `quote-${Date.now()}@pakka.test`;
  await page.getByLabel("Your name").fill("Asha Rao");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("a long phrase here");
  await page.getByRole("button", { name: "Send me a code" }).click();
  await page.getByLabel("6-digit code").waitFor();
  await page.getByLabel("6-digit code").fill(await codeFor(email));
  await page.getByRole("button", { name: "Confirm and continue" }).click();

  await expect(page.getByLabel("Customer name")).toHaveValue("Surat Textiles");
  await expect(page.getByRole("region", { name: "Preview" })).toContainText("₹2,950.00");
  await page.getByRole("button", { name: "Save invoice" }).click();
  await expect(page.getByRole("heading", { name: "Invoice INV-0001" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the GST calculator works from the keyboard alone", async ({ page }) => {
  await page.goto("/gst-calculator");
  const add = page.getByRole("radio", { name: "Add GST" });
  await expect(add).toBeEnabled();
  await add.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Price with GST (₹)")).toBeFocused();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("1050");
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("radio", { name: "5%", exact: true })).toBeChecked();
  await expect(page.getByText("₹1,000.00").first()).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Put this on an invoice" })).toBeFocused();
});

test("results copy, print and save", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/gst-calculator");
  await page.getByRole("button", { name: "Copy result" }).click();
  await expect(page.getByText("Copied")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("CGST 9%: ₹900.00");
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("heading", { name: "GST calculator" })).toBeVisible();
  await expect(page.getByText("₹11,800.00").first()).toBeVisible();
  await expect(page.getByLabel("Price before GST (₹)")).toBeHidden();
  await expect(page.getByRole("heading", { name: "Common questions" })).toBeHidden();
  await page.emulateMedia({ media: "screen" });

  await page.goto("/invoice-number-generator");
  await page.getByLabel("How many").fill("3");
  await page.getByLabel("For invoices dated").fill("2026-12-25");
  const csv = await downloadBytes(page, () => page.getByRole("button", { name: "Download CSV" }).click());
  expect(csv.name).toBe("invoice-numbers.csv");
  expect(csv.bytes.toString()).toBe("Invoice number\r\nINV/2026-27/0001\r\nINV/2026-27/0002\r\nINV/2026-27/0003");
});

test("a tool prints the PDF itself, inside the page's security policy", async ({ page }) => {
  const errors = watchForErrors(page);
  await page.goto("/receipt-generator");
  await page.getByLabel("Amount received (₹)").fill("5000");
  await page.getByLabel("Received towards").fill("Advance");
  await page.getByLabel("Customer name").fill("Mehta Stores");
  await page.getByLabel("Business name").fill("Rao Traders");
  await page.getByLabel("State").selectOption("27");
  await expect(page.getByText("Ready to download")).toBeVisible();
  const [response] = await Promise.all([page.waitForResponse("**/api/tools/document"), page.getByRole("button", { name: "Print" }).click()]);
  expect(response.headers()["content-type"]).toContain("application/pdf");
  await expect(page.locator("#print-frame")).toHaveAttribute("src", /^blob:/);
  expect(errors).toEqual([]);
});

test("an unfinished document says what is missing where the person is looking", async ({ page }) => {
  await page.goto("/quotation-generator");
  await page.getByLabel("Item 1", { exact: true }).fill("Site survey");
  await page.getByRole("button", { name: "Download PDF" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "6 details" })).toBeInViewport();
  await expect(page.getByLabel("Business name")).toHaveAccessibleDescription("Enter your business name");
  const first = page.getByLabel("Price (₹)");
  await expect(first).toBeFocused();
  await expect(first).toHaveAccessibleDescription(/price/);
  // Nothing sticky may cover the field that needs attention.
  expect(await first.evaluate((field) => {
    const box = field.getBoundingClientRect();
    return field.contains(document.elementFromPoint(box.left + box.width / 2, box.top + 4)) && field.contains(document.elementFromPoint(box.left + box.width / 2, box.bottom - 4));
  })).toBe(true);
});

test("on a phone the page is one tap away from anywhere in the form", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/quotation-generator");
  await page.getByLabel("Signatory name").fill("Asha Rao");
  await page.getByText("Preview", { exact: true }).click();
  await expect(page.getByRole("region", { name: "Preview" }).getByRole("button", { name: "Turn into an invoice" })).toBeInViewport();
  await expect(page.getByRole("region", { name: "Preview" })).toContainText("Asha Rao");
  await page.getByText("Edit", { exact: true }).click();
  await expect(page.getByLabel("Signatory name")).toBeInViewport();
  await expect(page.getByRole("button", { name: "Download PDF" })).toBeInViewport();
});

test("the longest amounts stay inside the page on a small phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const [path, field] of [["/gst-calculator", "Price before GST (₹)"], ["/discount-calculator", "Original price (₹)"], ["/profit-margin-calculator", "Cost (₹)"]] as const) {
    await page.goto(path);
    await page.getByLabel(field).fill("9999999999.99");
    expect(await page.evaluate(() => {
      const ticket = document.querySelector("section[aria-label] .border-ink.bg-sheet")!.getBoundingClientRect();
      const over = [...document.querySelectorAll("section[aria-label] :is(p, dd, dt, td, li, strong)")].filter((node) => node.scrollWidth > node.clientWidth + 1 && getComputedStyle(node).display !== "inline" && !node.classList.contains("sr-only"));
      return { page: document.documentElement.scrollWidth - innerWidth, inside: ticket.right <= innerWidth, over: over.map((node) => node.textContent) };
    }), path).toEqual({ page: 0, inside: true, over: [] });
  }
});
