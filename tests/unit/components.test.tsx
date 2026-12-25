// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DocumentSheet } from "@/components/invoice/document-sheet";
import { InvoiceEditor, NewInvoiceEditor, type InvoiceEditorProps } from "@/components/invoice/invoice-editor";
import { TrendChart } from "@/components/charts/charts";
import { AppShell } from "@/components/dashboard/app-header";
import { Analytics } from "@/components/layout/analytics";
import { FaqBrowser } from "@/components/marketing/faq-browser";
import { PriceScale } from "@/components/marketing/price-scale";
import { StartBill } from "@/components/marketing/start-bill";
import { DiscountCalculator } from "@/components/tools/discount-calculator";
import { DocumentTool } from "@/components/tools/document-tool";
import { GstCalculator } from "@/components/tools/gst-calculator";
import { MarginCalculator } from "@/components/tools/margin-calculator";
import { NumberGenerator } from "@/components/tools/number-generator";
import { ReceiptTool } from "@/components/tools/receipt-tool";
import { openInEditor, saveDraft } from "@/lib/draft";
import { blankInvoice } from "@/modules/documents/blank";
import { previewDocument } from "@/modules/documents/preview";
import { SAMPLE_INVOICE } from "@/modules/documents/sample";
import { invoiceInput } from "../setup/fixtures";

const address = vi.hoisted(() => ({ path: "/dashboard/invoices/ck123" }));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => address.path }));
// jsdom cannot change pages. The draft is still saved, and tests/e2e follows the visitor to the editor.
vi.mock("@/lib/draft", async (load) => { const draft = await load<typeof import("@/lib/draft")>(); return { ...draft, openInEditor: vi.fn(draft.saveDraft) }; });

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  sessionStorage.clear();
  localStorage.clear();
});
const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const TEMPLATES = [
  { key: "classic", name: "Classic", description: "Plain", tier: "FREE" as const }, { key: "band", name: "Band", description: "Bold", tier: "PREMIUM" as const },
];
const props: InvoiceEditorProps = {
  initial: blankInvoice({ business: null, number: "INV-0001", today: "2026-12-25" }), past: [], templates: TEMPLATES, remaining: 5, hasProfile: false,
  plan: { watermark: true, premiumTemplates: false, logoUrl: null, signatureUrl: null },
};
const preview = () => screen.getByRole("region", { name: "Preview" });

describe("invoice editor", () => {
  it("recalculates as items are added, changed and removed", async () => {
    const user = userEvent.setup();
    render(<InvoiceEditor {...props} />);
    await user.type(screen.getByLabelText("Price (₹)"), "1000");
    expect(preview()).toHaveTextContent("₹1,180.00");
    await user.click(screen.getByRole("button", { name: "Add item" }));
    await user.type(screen.getAllByLabelText("Price (₹)")[1]!, "500");
    expect(preview()).toHaveTextContent("₹1,770.00");
    await user.click(screen.getByRole("button", { name: "Remove item 1" }));
    expect(preview()).toHaveTextContent("₹590.00");
    expect(screen.getByLabelText("Price (₹)")).toHaveValue("500");
    expect(screen.getByRole("button", { name: "Remove item 1" })).toBeDisabled();
  });

  it("marks what is missing and sends nothing", async () => {
    const user = userEvent.setup();
    render(<main><InvoiceEditor {...props} /></main>);
    await user.click(screen.getByRole("button", { name: "Save invoice" }));
    expect(screen.getByRole("alert")).toHaveTextContent("marked in red");
    expect(screen.getByLabelText("Customer name")).toHaveAccessibleDescription(/./);
    expect(screen.getByLabelText("Customer name")).toBeInvalid();
    expect(screen.getByLabelText("Business name")).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("counts what is missing, and the count leads to it", async () => {
    const user = userEvent.setup();
    render(<main><InvoiceEditor {...props} initial={{ ...invoiceInput(), customer: { ...invoiceInput().customer, name: "" } }} /></main>);
    await user.click(screen.getByRole("button", { name: "1 detail to fill in" }));
    expect(screen.getByLabelText("Customer name")).toHaveFocus();
    await user.keyboard("Mehta Stores");
    expect(screen.getByText("Ready to save")).toBeInTheDocument();
  });

  it("copies an item and says which GST applies", async () => {
    const user = userEvent.setup();
    render(<InvoiceEditor {...props} initial={invoiceInput()} />);
    await user.click(screen.getByRole("button", { name: "Copy item 1" }));
    expect(screen.getByLabelText("Item 2")).toHaveValue(invoiceInput().items[0]!.name);
    expect(screen.getByText(/so the tax is CGST and SGST/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Place of supply"), "24");
    expect(screen.getByText(/to Gujarat, so the tax is IGST/)).toBeInTheDocument();
  });

  it("fills in a past customer with one tap", async () => {
    const user = userEvent.setup();
    render(<InvoiceEditor {...props} past={[{ name: "Mehta Stores", address: "Pune", gstin: "", email: "", phone: "98200" }]} />);
    await user.click(screen.getByRole("button", { name: "Mehta Stores" }));
    expect(screen.getByLabelText("Customer name")).toHaveValue("Mehta Stores");
    expect(screen.getByRole("button", { name: "Mehta Stores" })).toHaveAttribute("aria-pressed", "true");
  });

  it("saves with one request key, so a retry cannot create a second invoice", async () => {
    const user = userEvent.setup();
    render(<InvoiceEditor {...props} initial={invoiceInput()} hasProfile />);
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    await user.click(screen.getByRole("button", { name: "Save invoice" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("could not reach the server");
    fetchMock.mockResolvedValueOnce(reply(201, { id: "ck1" }));
    await user.click(screen.getByRole("button", { name: "Save invoice" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/dashboard/invoices/ck1?created=1"));
    const keys = fetchMock.mock.calls.map(([, init]) => (init!.headers as Record<string, string>)["idempotency-key"]);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });

  it("uses a new request key once the invoice has changed, so the change is not lost", async () => {
    const user = userEvent.setup();
    render(<InvoiceEditor {...props} initial={invoiceInput()} />);
    fetchMock.mockRejectedValueOnce(new TypeError("offline"));
    await user.click(screen.getByRole("button", { name: "Save invoice" }));
    await screen.findByRole("alert");
    await user.type(screen.getByLabelText("Notes"), "Fragile");
    fetchMock.mockResolvedValueOnce(reply(201, { id: "ck1" }));
    await user.click(screen.getByRole("button", { name: "Save invoice" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [first, second] = fetchMock.mock.calls.map(([, init]) => (init!.headers as Record<string, string>)["idempotency-key"]);
    expect(second).not.toBe(first);
  });

  it("shows the server's field errors, such as a number already in use", async () => {
    const user = userEvent.setup();
    render(<InvoiceEditor {...props} initial={invoiceInput()} />);
    fetchMock.mockResolvedValueOnce(reply(409, { error: { code: "DUPLICATE_NUMBER", message: "Already used.", fields: { number: "Already used this year" } } }));
    await user.click(screen.getByRole("button", { name: "Save invoice" }));
    await waitFor(() => expect(screen.getByLabelText("Invoice number")).toBeInvalid());
    await user.type(screen.getByLabelText("Invoice number"), "9");
    expect(screen.getByLabelText("Invoice number")).toBeValid();
  });

  it("locks Premium templates and stops at the free limit", () => {
    render(<InvoiceEditor {...props} remaining={0} />);
    expect(screen.getByRole("radio", { name: /Band/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save invoice" })).toBeDisabled();
    expect(screen.getByText(/used every free invoice/)).toBeInTheDocument();
  });

  it("says that a new number counts, before it is saved, and that other edits do not", async () => {
    const user = userEvent.setup();
    const issued = { ...props, id: "ck1", initial: invoiceInput(), issuedNumber: "INV-0001" };
    const { rerender } = render(<InvoiceEditor {...issued} remaining={3} />);
    const number = () => screen.getByLabelText("Invoice number");
    await user.type(screen.getByLabelText("Notes"), "Fragile");
    expect(number()).not.toHaveAccessibleDescription();
    expect(screen.getByText("Not saved yet")).toBeInTheDocument();
    await user.type(number(), "9");
    expect(number()).toHaveAccessibleDescription(/counts as a new invoice. You have 3 left/);
    expect(screen.getByText("Uses 1 free invoice")).toBeInTheDocument();
    rerender(<InvoiceEditor {...issued} remaining={0} />);
    expect(number()).toHaveAccessibleDescription(/none left this month, so go back to INV-0001/);
    // Free again as a draft, and on Premium.
    await user.selectOptions(screen.getByLabelText("Status"), "Draft");
    expect(number()).not.toHaveAccessibleDescription();
    await user.selectOptions(screen.getByLabelText("Status"), "Issued, unpaid");
    rerender(<InvoiceEditor {...issued} remaining={null} />);
    expect(number()).not.toHaveAccessibleDescription();
  });

  it("starts from a quotation's draft, but keeps the saved business", () => {
    saveDraft({ customer: { name: "Surat Textiles", address: "", gstin: "", email: "", phone: "" }, seller: { ...SAMPLE_INVOICE.seller, name: "Typed Elsewhere" } });
    const initial = { ...props.initial, seller: { ...SAMPLE_INVOICE.seller, name: "Saved Business" } };
    const { unmount } = render(<NewInvoiceEditor {...props} initial={initial} hasProfile fromDraft />);
    expect(screen.getByLabelText("Customer name")).toHaveValue("Surat Textiles");
    expect(screen.getByLabelText("Business name")).toHaveValue("Saved Business");
    unmount();
    render(<NewInvoiceEditor {...props} fromDraft={false} />);
    expect(screen.getByLabelText("Customer name")).toHaveValue("");
  });
});

describe("document sheet", () => {
  it("draws the watermark only when told to", () => {
    const { view } = previewDocument("INVOICE", SAMPLE_INVOICE);
    const { rerender, container } = render(<DocumentSheet view={view} watermark />);
    expect(container).toHaveTextContent("Made with PakkaBill Free");
    rerender(<DocumentSheet view={view} />);
    expect(container).not.toHaveTextContent("Made with PakkaBill Free");
  });
  it("shows text as text", () => {
    const { view } = previewDocument("INVOICE", { ...SAMPLE_INVOICE, notes: "<img src=x onerror=alert(1)>" });
    const { container } = render(<DocumentSheet view={view} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container).toHaveTextContent("<img src=x onerror=alert(1)>");
  });
});

describe("calculators", () => {
  it("removes GST from an inclusive price and hands it to the editor", async () => {
    const user = userEvent.setup();
    render(<GstCalculator />);
    await user.click(screen.getByRole("radio", { name: "Take GST out" }));
    const amount = screen.getByLabelText("Price with GST (₹)");
    await user.clear(amount);
    await user.type(amount, "1180");
    expect(screen.getAllByText("₹1,000.00")).not.toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Put this on an invoice" }));
    expect(openInEditor).toHaveBeenCalledOnce();
    expect(JSON.parse(sessionStorage.getItem("pb_invoice_draft")!)).toMatchObject({ pricesIncludeTax: true, items: [{ unitPrice: "1180.00", gstRate: "18" }] });
  });
  it("explains a sale price above the original", async () => {
    const user = userEvent.setup();
    render(<DiscountCalculator />);
    await user.click(screen.getByRole("radio", { name: "Discount %" }));
    await user.clear(screen.getByLabelText("Sale price (₹)"));
    await user.type(screen.getByLabelText("Sale price (₹)"), "9000");
    expect(screen.getByLabelText("Sale price (₹)")).toHaveAccessibleDescription("The sale price is above the original price");
  });
  it("waits for a blank amount and explains a wrong one, without showing a made-up zero", async () => {
    const user = userEvent.setup();
    render(<GstCalculator />);
    const amount = screen.getByLabelText("Price before GST (₹)");
    await user.clear(amount);
    expect(screen.getByText("Enter a price to see its GST")).toBeInTheDocument();
    expect(amount).not.toHaveAttribute("aria-invalid");
    await user.type(amount, "12.345");
    expect(amount).toHaveAccessibleDescription("Enter an amount like 1500 or 1500.50");
    expect(screen.getByText("Fix the marked field to see the answer")).toBeInTheDocument();
    for (const name of ["Put this on an invoice", "Copy result", "Print"]) expect(screen.getByRole("button", { name })).toBeDisabled();
  });
  it.each([["GST", GstCalculator, "Price before GST (₹)"], ["discount", DiscountCalculator, "Original price (₹)"], ["margin", MarginCalculator, "Selling price (₹)"]] as const)(
    "leaves every figure blank in the %s calculator until there is an answer", async (_, Calculator, field) => {
      const user = userEvent.setup();
      const { container } = render(<Calculator />);
      const amount = screen.getByLabelText(field);
      for (const typed of ["{Backspace}", "abc"]) {
        await user.clear(amount);
        await user.type(amount, typed);
        expect(container).not.toHaveTextContent("₹0.00");
      }
    });
  it("offers every listed rate and any other", async () => {
    const user = userEvent.setup();
    render(<GstCalculator />);
    await user.click(screen.getByRole("radio", { name: "40%" }));
    expect(screen.getByText("CGST 20%")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Another rate" }));
    await user.clear(screen.getByLabelText("Rate (%)"));
    await user.type(screen.getByLabelText("Rate (%)"), "0.25");
    expect(screen.getAllByText("₹10,025.00")).not.toHaveLength(0);
    await user.type(screen.getByLabelText("Rate (%)"), "x");
    expect(screen.getByLabelText("Rate (%)")).toHaveAccessibleDescription("Enter a rate from 0 to 100, with up to 2 decimals");
  });
  it("puts two discounts on the invoice as the rupees they come to", async () => {
    const user = userEvent.setup();
    render(<DiscountCalculator />);
    await user.type(screen.getByLabelText("Then a second discount (%)"), "10");
    expect(screen.getByText("After 20% off").parentElement).toHaveTextContent("₹2,000.00");
    expect(screen.getByText("After 10% more").parentElement).toHaveTextContent("₹1,800.00");
    await user.click(screen.getByRole("button", { name: "Put this on an invoice" }));
    expect(JSON.parse(sessionStorage.getItem("pb_invoice_draft")!)).toMatchObject({ items: [{ unitPrice: "2500.00", discountType: "AMOUNT", discountValue: "700.00" }] });
  });
  it("names a loss and keeps it off an invoice", async () => {
    const user = userEvent.setup();
    render(<MarginCalculator />);
    await user.clear(screen.getByLabelText("Selling price (₹)"));
    await user.type(screen.getByLabelText("Selling price (₹)"), "600");
    expect(screen.getByText("You lose on each sale").parentElement).toHaveTextContent("₹200.00");
    expect(screen.getByText("Margin (share of the price)").parentElement).toHaveTextContent("-33.33%");
    expect(screen.getByText("You lose")).toHaveTextContent("₹200.00");
    expect(screen.getByRole("button", { name: "Put this on an invoice" })).toBeDisabled();
  });
  it("marks the matching row of the price table", async () => {
    render(<MarginCalculator />);
    const row = screen.getByRole("row", { current: true });
    expect(row).toHaveTextContent("20%25%₹200.00₹1,000.00");
  });
  it("shows which characters are over the limit and holds back the list", async () => {
    const user = userEvent.setup();
    render(<NumberGenerator />);
    await user.clear(screen.getByLabelText("Starts with"));
    await user.type(screen.getByLabelText("Starts with"), "BRANCH");
    expect(screen.getByText(/19 characters. GST allows 16/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy the list" })).toBeDisabled();
    await user.click(screen.getAllByRole("radio")[1]!);
    expect(screen.getByLabelText("Starts with")).toHaveValue("INV");
    expect(screen.getByRole("button", { name: "Copy the list" })).toBeEnabled();
  });
});

describe("document tools", () => {
  it("counts what is missing, then marks it, without calling the server", async () => {
    const user = userEvent.setup();
    render(<DocumentTool kind="QUOTATION" />);
    expect(screen.getByText("7 details to fill in")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Customer name"), "Mehta Stores");
    expect(screen.getByText("6 details to fill in")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Download PDF" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Fill in the 6 details marked in red, then download again.");
    expect(screen.getByLabelText("Business name")).toHaveAccessibleDescription("Enter your business name");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("moves the validity date and writes the advance into the terms", async () => {
    const user = userEvent.setup();
    render(<DocumentTool kind="PROFORMA" />);
    const until = screen.getByLabelText<HTMLInputElement>("Valid until");
    const before = until.value;
    await user.click(screen.getByRole("radio", { name: "30 days" }));
    expect(until.value > before).toBe(true);
    await user.click(screen.getByRole("radio", { name: "50% advance" }));
    expect(screen.getByLabelText("Payment terms")).toHaveValue("50% advance with the order, balance before dispatch");
    expect(preview()).toHaveTextContent("50% advance with the order");
  });
  it("splits a proforma into what to pay now and later", async () => {
    const user = userEvent.setup();
    render(<DocumentTool kind="PROFORMA" />);
    await user.click(screen.getByLabelText("Charge GST"));
    await user.type(screen.getByLabelText("Price (₹)"), "1000");
    await user.click(screen.getByRole("radio", { name: "30% advance" }));
    expect(screen.getByText("To pay now").parentElement).toHaveTextContent("₹300.00");
    expect(screen.getByText("Later").parentElement).toHaveTextContent("₹700.00");
    fireEvent.change(screen.getByRole("slider"), { target: { value: "40" } });
    expect(screen.getByLabelText("Payment terms")).toHaveValue("40% advance with the order, balance before dispatch");
    expect(screen.getByText("To pay now").parentElement).toHaveTextContent("₹400.00");
  });
  it("points out an e-way bill only above ₹50,000", async () => {
    const user = userEvent.setup();
    render(<DocumentTool kind="CHALLAN" />);
    // Moving goods for job work is not a sale, so tax is off until it is asked for.
    expect(screen.getByRole("radio", { name: "Job work" })).toBeChecked();
    expect(screen.getByLabelText("Charge GST")).not.toBeChecked();
    await user.type(screen.getByLabelText("Price (₹)"), "50000");
    expect(screen.getByLabelText("E-way bill number")).toHaveAccessibleDescription("If you have made one on the government portal.");
    await user.type(screen.getByLabelText("Price (₹)"), "{backspace}1");
    expect(screen.getByLabelText("E-way bill number")).toHaveAccessibleDescription(/worth ₹50,001.00/);
  });
  it("writes the receipt amount in words and mentions the stamp only for larger cash", async () => {
    const user = userEvent.setup();
    render(<ReceiptTool />);
    await user.type(screen.getByLabelText("Amount received (₹)"), "125000.50");
    expect(screen.getAllByText("Rupees One Lakh Twenty Five Thousand and Fifty Paise Only")).toHaveLength(2);
    expect(screen.queryByText(/revenue stamp/)).toBeNull();
    await user.click(screen.getByRole("radio", { name: "Cash" }));
    expect(screen.getByText(/revenue stamp/)).toBeInTheDocument();
  });
});

describe("public pages", () => {
  it("hands the bill at the end of the homepage to the editor", async () => {
    const user = userEvent.setup();
    render(<StartBill />);
    await user.type(screen.getByLabelText("Bill to"), "Mehta Stores");
    await user.type(screen.getByLabelText("Amount (₹)"), "1500");
    await user.click(screen.getByRole("button", { name: "Make this bill" }));
    expect(openInEditor).toHaveBeenCalledWith(expect.objectContaining({ customer: expect.objectContaining({ name: "Mehta Stores" }), items: [expect.objectContaining({ unitPrice: "1500" })] }));
  });
  it("prices Premium per invoice, and only past the free limit", () => {
    render(<PriceScale />);
    expect(screen.getByText("₹12.45")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "5" } });
    expect(screen.getByText("The Free plan covers you.")).toBeInTheDocument();
  });
  it("searches questions and answers together", async () => {
    const user = userEvent.setup();
    render(<FaqBrowser groups={[{ heading: "GST", questions: [{ q: "Which tax applies?", a: "IGST between states." }, { q: "Do you file returns?", a: "No." }] }]} />);
    await user.type(screen.getByLabelText("Search the questions"), "igst");
    expect(await screen.findByText("1 answer")).toBeInTheDocument();
    expect(screen.queryByText("Do you file returns?")).toBeNull();
    await user.type(screen.getByLabelText("Search the questions"), " zebra");
    expect(await screen.findByText("Nothing matches.")).toBeInTheDocument();
  });
});

describe("signed-in shell", () => {
  it("leaves no draft behind for the next person when logging out", async () => {
    const user = userEvent.setup();
    saveDraft({ customer: { name: "Surat Textiles", address: "", gstin: "", email: "", phone: "" } });
    fetchMock.mockResolvedValue(reply(200, { ok: true }));
    render(<AppShell name="Asha Rao" email="asha@pakka.test" quota={null}>Page</AppShell>);
    await user.click(screen.getAllByRole("button", { name: "Log out", hidden: true })[0]!);
    await waitFor(() => expect(sessionStorage).toHaveLength(0));
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/auth/logout");
  });
});

describe("analytics", () => {
  const withTag = async (path: string) => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_GA_ID", "G-TEST");
    address.path = path;
    document.querySelectorAll("script[src*=googletagmanager]").forEach((script) => script.remove());
    delete window.gtag;
    return import("@/components/layout/analytics");
  };
  const paused = () => (window as unknown as Record<string, unknown>)["ga-disable-G-TEST"];
  afterEach(() => { address.path = "/dashboard/invoices/ck123"; vi.unstubAllEnvs(); });

  it("never loads in the admin area, and stops there if it was already running", async () => {
    localStorage.setItem("pb_analytics", "granted");
    const { Analytics: WithId } = await withTag("/admin/secret/users");
    const { rerender } = render(<WithId />);
    expect(document.querySelector("script[src*=googletagmanager]")).toBeNull();
    expect(paused()).toBe(true);
    address.path = "/dashboard";
    rerender(<WithId />);
    expect(document.querySelector("script[src*=googletagmanager]")).not.toBeNull();
    expect(paused()).toBe(false);
    address.path = "/admin/secret";
    rerender(<WithId />);
    expect(paused()).toBe(true);
    expect(JSON.stringify(window.dataLayer!.map((entry) => Array.from(entry as ArrayLike<unknown>)))).not.toContain("secret");
  });
  it("can be turned off later, which removes its cookies", async () => {
    localStorage.setItem("pb_analytics", "granted");
    document.cookie = "_ga=GA1.1.1; path=/";
    const { Analytics: WithId, AnalyticsSetting } = await withTag("/privacy");
    const user = userEvent.setup();
    render(<><WithId /><AnalyticsSetting /></>);
    expect(paused()).toBe(false);
    await user.click(screen.getByRole("button", { name: "Turn it off" }));
    expect(screen.getByText(/is off for this browser/)).toBeInTheDocument();
    expect(paused()).toBe(true);
    expect(document.cookie).not.toContain("_ga");
  });

  it("loads nothing until allowed, then reports addresses without ids", async () => {
    const { Analytics: WithId } = await withTag("/dashboard/invoices/ck123");
    const user = userEvent.setup();
    render(<WithId />);
    expect(document.querySelector("script[src*=googletagmanager]")).toBeNull();
    await user.click(within(screen.getByRole("region", { name: "Analytics choice" })).getByRole("button", { name: "Allow" }));
    expect(document.querySelector("script[src*=googletagmanager]")).not.toBeNull();
    const sent = JSON.stringify(window.dataLayer!.map((entry) => Array.from(entry as ArrayLike<unknown>)));
    expect(sent).toContain("/dashboard/invoices/id");
    expect(sent).not.toContain("ck123");
  });
  it("renders nothing without a measurement id", () => {
    const { container } = render(<Analytics />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("a chart", () => {
  const points = [["Jan", "Jan 2026"], ["Feb", "Feb 2026"], ["Mar", "Mar 2026"]].map(([short, long]) => ({ short: short!, long: long! }));
  const chart = (values: number[]) => render(<TrendChart title="Collected" unit="rupees" empty="Nothing collected yet" points={points} series={[{ name: "Collected", tone: "carbon", values, labels: values.map((value) => `₹${value}.00`) }]} />);

  it("is one tab stop that reads out each month", async () => {
    const user = userEvent.setup();
    chart([100, 250, 400]);
    await user.tab();
    const plot = screen.getByRole("slider", { name: "Collected" });
    expect(plot).toHaveFocus();
    expect(plot).toHaveAttribute("aria-valuetext", "Mar 2026: Collected ₹400.00");
    await user.keyboard("{Home}");
    expect(plot).toHaveAttribute("aria-valuetext", "Jan 2026: Collected ₹100.00");
    await user.keyboard("{ArrowLeft}{ArrowRight}");
    expect(plot).toHaveAttribute("aria-valuetext", "Feb 2026: Collected ₹250.00");
  });
  it("offers the same figures as a table", () => {
    chart([100, 250, 400]);
    expect(within(screen.getByRole("table", { hidden: true })).getByText("₹250.00")).toBeInTheDocument();
  });
  it("says so when there is nothing to draw", () => {
    chart([0, 0, 0]);
    expect(screen.getByText("Nothing collected yet")).toBeInTheDocument();
  });
});
