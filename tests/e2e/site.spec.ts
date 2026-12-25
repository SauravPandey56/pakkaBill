import { expect, test, type Page } from "@playwright/test";
import { TOOLS } from "../../src/config/tools";
import { item } from "../setup/fixtures";
import { ADMIN_PATH } from "./environment";
import { createInvoice, query, signIn, watchForErrors } from "./helpers";

const PAGES = ["/", "/features", "/pricing", "/about", "/contact", "/faq", "/privacy", "/terms", "/refunds", ...TOOLS.map((tool) => `/${tool.slug}`)];

test("every public page has its own metadata, one h1 and working links", async ({ request }) => {
  const titles = new Set<string>();
  const links = new Set<string>();
  for (const path of PAGES) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    const html = await response.text();
    titles.add(/<title>(.*?)<\/title>/.exec(html)![1]!);
    expect(html.match(/<h1[ >]/g), path).toHaveLength(1);
    expect(html, path).toMatch(/<meta name="description" content="[^"]{50,170}"/);
    expect(html, path).toMatch(new RegExp(`<link rel="canonical" href="https?://[^"/]+${path === "/" ? "/?" : path}"`));
    expect(html, path).toContain('property="og:image"');
    for (const [, href] of html.matchAll(/<a [^>]*href="(\/[^"#]*)/g)) links.add(href!.replaceAll("&amp;", "&"));
  }
  expect(titles.size).toBe(PAGES.length);
  for (const link of links) expect((await request.get(link)).status(), link).toBeLessThan(400);
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap.match(/<loc>/g)).toHaveLength(PAGES.length);
});

for (const width of [320, 360, 768, 1024, 1280]) {
  test(`no page scrolls sideways at ${width} pixels`, async ({ page, context }) => {
    // Someone for the admin to manage, with a payment and a long address.
    const { id } = await signIn(context, { premium: true });
    await query(`UPDATE "User" SET email = $2 WHERE id = $1`, [id, `accounts.receivable.${id.slice(0, 8)}@venkateshwara-industrial-components.test`]);
    await query(`INSERT INTO "Payment" (id, "userId", "providerPaymentId", "amountPaise", currency, status, "paidAt", "updatedAt") VALUES ($1, $1, $2, 24900, 'INR', 'CAPTURED', now(), now())`, [id, `pay_${id}`]);
    await signIn(context, { admin: true });
    await createInvoice(context);
    // As long as a real company name and a large total get.
    const customer = { name: "Shri Venkateshwara Industrial Components and Fabrication Works Private Limited", address: "", gstin: "", email: "", phone: "" };
    await createInvoice(context, { number: "INV-0002", customer, items: [item({ unitPrice: "98765432.10" })] });
    await page.setViewportSize({ width, height: 800 });
    const signedIn = ["", "/invoices", "/invoices/new", "/business", "/billing", "/settings"].map((path) => `/dashboard${path}`);
    const admin = ["", "/users", "/subscriptions", "/payments", "/audit"].map((path) => ADMIN_PATH + path);
    for (const path of [...PAGES, ...signedIn, ...admin]) {
      await page.goto(path);
      await expect(page.locator("main .skeleton")).toHaveCount(0);
      const overflow = await page.evaluate(() => Math.max(...[document.documentElement, document.body].map((node) => node.scrollWidth)) - document.documentElement.clientWidth);
      expect(overflow, path).toBeLessThanOrEqual(0);
      const cut = await page.evaluate(() => [...document.querySelectorAll("main table, main .card ol > li")].filter((part) => part.getBoundingClientRect().right > part.parentElement!.getBoundingClientRect().right + 1).length);
      expect(cut, `tables or lists wider than their card on ${path}`).toBe(0);
      const broken = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("main .figure")].filter((figure) => figure.textContent!.startsWith("₹") && figure.offsetHeight > 1.5 * parseFloat(getComputedStyle(figure).lineHeight)).map((figure) => figure.textContent));
      expect(broken, `amounts split over two lines on ${path}`).toEqual([]);
    }
  });
}

test("the chosen dates and tab are in view on a phone", async ({ page, context }) => {
  await signIn(context, { admin: true });
  await createInvoice(context);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/dashboard");
  const dates = page.getByRole("navigation", { name: "Dates" });
  await dates.scrollIntoViewIfNeeded();
  await expect(dates.getByRole("link", { name: "Last 12 months" })).toBeInViewport({ ratio: 1 });
  await page.goto("/dashboard/invoices?status=CANCELLED");
  await expect(page.getByRole("navigation", { name: "Status" }).getByRole("link", { name: "Cancelled" })).toBeInViewport({ ratio: 1 });
  await page.goto(`${ADMIN_PATH}/audit?group=invoices`);
  await expect(page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Audit log" })).toBeInViewport({ ratio: 1 });
});

test.describe("the 3D hero", () => {
  /** The part of the screen the bill book occupies at 1280 x 800, and the share of it that differs between two pictures. */
  const picture = (page: Page) => page.screenshot({ clip: { x: 600, y: 70, width: 680, height: 640 } });
  const changed = (page: Page, before: Buffer, after: Buffer) => page.evaluate(async (pictures) => {
    const [a, b] = await Promise.all(pictures.map(async (base64) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0))]));
      const context = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, image.width, image.height).data;
    }));
    let count = 0;
    for (let i = 0; i < a!.length; i += 4) if (Math.abs(a![i]! - b![i]!) + Math.abs(a![i + 1]! - b![i + 1]!) + Math.abs(a![i + 2]! - b![i + 2]!) > 24) count += 1;
    return (400 * count) / a!.length;
  }, [before.toString("base64"), after.toString("base64")]);
  const live = (page: Page) => expect(page.locator('[data-scene="live"]')).toHaveCount(1, { timeout: 30_000 });

  test("is drawn by WebGL, moves by itself and follows the pointer", async ({ page }) => {
    test.setTimeout(150_000); // Test machines draw WebGL in software, at a few frames a second.
    const errors = watchForErrors(page);
    let second!: Buffer;
    // A picture can take seconds there, and so miss the opening, after which slow machines rest the
    // scene on purpose. Loading the page again replays it. A scene that never moves fails every time.
    await expect(async () => {
      await page.goto("/");
      await live(page);
      const first = await picture(page);
      await page.waitForTimeout(700);
      second = await picture(page);
      expect(await changed(page, first, second), "percent changed with nothing touched").toBeGreaterThan(1);
    }).toPass({ timeout: 90_000 });

    const canvas = page.locator("canvas");
    await canvas.evaluate((node) => { node.style.opacity = "0"; });
    expect(await changed(page, second, await picture(page)), "percent of the hero that is the canvas").toBeGreaterThan(20);
    await canvas.evaluate((node) => { node.style.opacity = ""; });

    await page.waitForTimeout(5000); // The opening has played.
    await page.mouse.move(620, 90);
    await page.waitForTimeout(2500);
    const left = await picture(page);
    await page.mouse.move(1270, 780, { steps: 4 });
    await page.waitForTimeout(2500);
    expect(await changed(page, left, await picture(page)), "percent changed by the pointer").toBeGreaterThan(8);
    expect(errors).toEqual([]);
  });

  test("scrolls its top leaf into the next section, and back", async ({ page }) => {
    await page.goto("/");
    await live(page);
    const canvas = page.locator("canvas");
    const chit = page.locator('[data-s="chit"]');
    const place = chit.locator("..");
    const end = await page.evaluate(() => document.querySelector("section")!.getBoundingClientRect().bottom);

    // On its way: the page's own chit is hidden while the leaf flies.
    await page.evaluate((y) => scrollTo(0, y), end * 0.6);
    await expect(place).toHaveCSS("opacity", "0");
    await expect(canvas).toBeVisible();
    // Landed: the chit is back and the scene has stopped.
    await page.evaluate((y) => scrollTo(0, y), end);
    await expect(canvas).toBeHidden();
    await expect(place).toHaveCSS("opacity", "1");
    await expect(chit).toBeInViewport();
    // Back at the top the scene runs again.
    await page.evaluate(() => scrollTo(0, 0));
    await expect(canvas).toBeVisible();
    // If the graphics driver drops the scene, the still version returns and so does the chit.
    await expect(place).toHaveCSS("opacity", "0");
    await canvas.evaluate((node: HTMLCanvasElement) => node.getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext());
    await expect(canvas).toHaveCount(0);
    await expect(place).toHaveCSS("opacity", "1");
    await expect(page.locator('[data-scene="still"]')).toBeVisible();
  });

  test("stays still, and is not downloaded, on phones and with reduced motion", async ({ browser }) => {
    for (const options of [{ viewport: { width: 390, height: 844 } }, { reducedMotion: "reduce" as const }]) {
      const context = await browser.newContext(options);
      const page = await context.newPage();
      const scripts: Promise<string>[] = [];
      page.on("response", (response) => { if (response.url().endsWith(".js")) scripts.push(response.text()); });
      await page.goto("/");
      await page.waitForLoadState("networkidle");
      await page.waitForTimeout(2000);
      await expect(page.locator('[data-scene="still"]')).toBeVisible();
      await expect(page.locator("canvas")).toHaveCount(0);
      expect(scripts.length).toBeGreaterThan(0);
      expect((await Promise.all(scripts)).some((script) => script.includes("WebGLRenderer"))).toBe(false);
      await context.close();
    }
  });

  test("keeps the still version where WebGL is not available", async ({ page }) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        return kind.startsWith("webgl") ? null : Reflect.apply(original, this, [kind, ...rest]);
      } as typeof original;
    });
    const errors = watchForErrors(page);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(2000);
    await expect(page.locator('[data-scene="still"]')).toBeVisible();
    await expect(page.locator("canvas")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});

test("reduced motion shows every story step on the page", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto("/");
  for (const step of ["It starts as a rough chit", "GST splits itself", "Premium lifts the mark"]) await expect(page.getByRole("heading", { name: step })).toBeVisible();
  await context.close();
});

test("the homepage reads in full with scripting off", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Out comes a pakka bill" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Make a free invoice" }).first()).toBeVisible();
  await context.close();
});

test("forms wait for their script, so nothing typed is lost and no password reaches the address bar", async ({ page }) => {
  await page.route(/\/_next\/static\/.*\.js/, (route) => route.abort());
  for (const [path, field] of [["/quotation-generator", "Business name"], ["/gst-calculator", "Price before GST (₹)"]] as const) {
    await page.goto(path);
    await expect(page.getByLabel(field)).toBeDisabled();
  }
  await page.goto("/login");
  await page.getByLabel("Email address").fill("asha@pakka.test");
  await page.getByLabel("Password", { exact: true }).fill("my secret phrase");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Log in" })).toBeDisabled();
  await expect(page).toHaveURL("/login");
  await expect(page.locator("form")).toHaveAttribute("method", "post");
});

test("signed-in pages always load fresh from the public site, so they keep their own security policy", async ({ page, context }) => {
  await signIn(context);
  // The router cancels the click on a link that it handles itself, and the old page's policy would stay.
  const check = async (tab: Page, path: string) => {
    await tab.goto(path);
    await tab.waitForLoadState("networkidle");
    const handled = await tab.evaluate(() => {
      const result: Record<string, boolean> = {};
      const note = (event: Event) => { result[(event.target as Element).closest("a")!.getAttribute("href")!] ||= event.defaultPrevented; event.preventDefault(); };
      addEventListener("click", note);
      document.querySelectorAll<HTMLElement>('a[href^="/dashboard"], a[href^="/login"], a[href^="/register"], header a[href="/pricing"]').forEach((link) => link.click());
      removeEventListener("click", note);
      return result;
    });
    // A public link shows that the page's script is running and this check can fail.
    const { "/pricing": control, ...signedIn } = handled;
    expect(control, path).toBe(true);
    expect(Object.keys(signedIn).length, path).toBeGreaterThan(0);
    expect(Object.entries(signedIn).filter(([, prevented]) => prevented), path).toEqual([]);
  };
  await Promise.all([0, 1, 2, 3].map(async (part) => {
    const tab = await context.newPage();
    for (const path of PAGES.filter((_, i) => i % 4 === part)) await check(tab, path);
    await tab.close();
  }));
  // From pricing to billing, the payment window may load and an injected script may not run.
  await page.route("https://checkout.razorpay.com/**", (route) => route.fulfill({ contentType: "text/javascript", body: "window.checkoutLoaded = true" }));
  const tryBoth = async () => {
    await expect(page.getByRole("heading", { level: 1, name: "Billing" })).toBeVisible();
    return page.evaluate(async () => {
      document.body.insertAdjacentHTML("beforeend", '<img src="data:," onerror="window.injectedRan = true">');
      const checkout = Object.assign(document.createElement("script"), { src: "https://checkout.razorpay.com/v1/checkout.js" });
      await new Promise((resolve) => { checkout.onload = checkout.onerror = resolve; document.head.append(checkout); });
      await new Promise((resolve) => setTimeout(resolve, 300));
      return { checkoutLoaded: "checkoutLoaded" in window, injectedRan: "injectedRan" in window };
    });
  };
  await page.goto("/pricing");
  await page.getByRole("link", { name: "Get Premium" }).first().click();
  expect(await tryBoth()).toEqual({ checkoutLoaded: true, injectedRan: false });
  // Moving there without a full load is what went wrong before, and shows that this check can tell.
  await page.goto("/pricing");
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => (window as unknown as { next: { router: { push(path: string): void } } }).next.router.push("/dashboard/billing"));
  expect(await tryBoth()).toEqual({ checkoutLoaded: false, injectedRan: true });
});

test("the phone menu works from the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/pricing");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  const menu = page.getByRole("button", { name: "Menu" });
  await menu.focus();
  await page.keyboard.press("Enter");
  const nav = page.getByRole("navigation", { name: "Menu" });
  await expect(nav).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(nav).toBeHidden();
  await menu.click();
  await nav.getByRole("link", { name: "GST calculator" }).click();
  await expect(page).toHaveURL("/gst-calculator");
  await expect(nav).toBeHidden();
});

test("the contact form checks its fields and sends", async ({ page }) => {
  await page.goto("/contact");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByLabel("Your name")).toHaveAttribute("aria-invalid", "true");
  await page.getByLabel("Your name").fill("Asha Rao");
  await page.getByLabel("Email address").fill("asha@pakka.test");
  await page.getByLabel("Message").fill("My invoice will not download on my phone.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("Your message is sent.")).toBeVisible();
});
