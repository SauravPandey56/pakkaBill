import { beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@/lib/db";
let db: Awaited<ReturnType<typeof getDb>>;
beforeAll(async () => { db = await getDb(); });
import { readRange } from "@/lib/ranges";
import { getInsights, getOutstanding } from "@/modules/invoice/insights";
import { createInvoice, deleteInvoice, getInvoice, listInvoices, recentCustomers, setInvoiceStatus, suggestInvoiceNumber, updateInvoice } from "@/modules/invoice/service";
import { getUsage } from "@/modules/invoice/quota";
import { invoiceInput, item, makePremium, makeUser } from "../setup/fixtures";

const key = () => crypto.randomUUID();
const create = (userId: string, n: number, now?: Date, extra = {}) => createInvoice(userId, invoiceInput({ number: `INV-${String(n).padStart(4, "0")}`, ...extra }), key(), now);
const outcomes = async (jobs: Promise<unknown>[]) => {
  const results = await Promise.allSettled(jobs);
  return { ok: results.filter((r) => r.status === "fulfilled").length, codes: results.flatMap((r) => (r.status === "rejected" ? [r.reason.code] : [])) };
};

describe("saving", () => {
  it("stores exact amounts and reads them back", async () => {
    const user = await makeUser();
    const input = invoiceInput({ items: [item({ quantity: "2.5", unitPrice: "1234.56", discountValue: "10" }), item({ gstRate: "5", description: "Second" })] });
    const { id } = await createInvoice(user.id, input, key());
    const row = await db.invoice.findUniqueOrThrow({ where: { id }, include: { items: true } });
    expect(row.financialYear).toBe("2026-27");
    expect(row.supplyType).toBe("INTRA");
    // 2.5 x 1234.56 = 3086.40, less 10% = 2777.76, 9% + 9% = 250.00 each
    expect([row.subtotal, row.discountTotal, row.taxableTotal, row.cgstTotal, row.sgstTotal, row.roundOffAmount, row.grandTotal].map(String))
      .toEqual(["6086.4", "308.64", "5777.76", "325", "325", "0.24", "6428"]);
    const loaded = await getInvoice(user.id, id);
    expect(loaded.result.totals.grandTotal).toBe(642_800n);
    expect(loaded.input).toMatchObject({ number: input.number, seller: input.seller, customer: input.customer, dueDate: "2026-12-25" });
    expect(loaded.input.items.map((i) => i.description)).toEqual(["", "Second"]);
  });

  it("replaces items on edit and recalculates", async () => {
    const user = await makeUser();
    const { id } = await create(user.id, 1);
    await updateInvoice(user.id, id, invoiceInput({ items: [item({ quantity: "1", unitPrice: "100", gstRate: "0" })] }));
    const { input, result } = await getInvoice(user.id, id);
    expect(input.items).toHaveLength(1);
    expect(result.totals.grandTotal).toBe(10_000n);
    expect(await db.invoiceItem.count()).toBe(1);
  });

  it("applies simultaneous edits one after another", async () => {
    const user = await makeUser();
    const { id } = await create(user.id, 1);
    const edits = [1, 2, 3, 4].map((n) => updateInvoice(user.id, id, invoiceInput({ items: Array.from({ length: n }, () => item()) })));
    expect((await outcomes(edits)).ok).toBe(4);
    const { input, result } = await getInvoice(user.id, id);
    expect(result.lines).toHaveLength(input.items.length);
    expect(result.totals.taxable).toBe(BigInt(input.items.length) * 300_000n);
  });

  it("refuses edits and status changes once cancelled", async () => {
    const user = await makeUser();
    const { id } = await create(user.id, 1);
    await setInvoiceStatus(user.id, id, "CANCELLED");
    await expect(updateInvoice(user.id, id, invoiceInput())).rejects.toMatchObject({ code: "CANCELLED" });
    await expect(setInvoiceStatus(user.id, id, "PAID")).rejects.toMatchObject({ code: "CANCELLED" });
  });
});

describe("invoice numbers", () => {
  it("rejects a duplicate in the same financial year and gives the quota back", async () => {
    const user = await makeUser();
    await create(user.id, 1);
    await expect(create(user.id, 1)).rejects.toMatchObject({ status: 409, code: "DUPLICATE_NUMBER" });
    expect(await getUsage(db, user.id)).toBe(1);
  });
  it("allows the same number in another year or for another user", async () => {
    const [a, b] = [await makeUser(), await makeUser()];
    await create(a.id, 1);
    await create(a.id, 1, undefined, { issueDate: "2026-03-31", dueDate: "" });
    await create(b.id, 1);
    expect(await db.invoice.count()).toBe(3);
  });
  it("lets only one of many simultaneous requests take a number", async () => {
    const user = await makeUser();
    const { ok, codes } = await outcomes(Array.from({ length: 5 }, () => create(user.id, 7)));
    expect(ok).toBe(1);
    expect(new Set(codes)).toEqual(new Set(["DUPLICATE_NUMBER"]));
    expect(await getUsage(db, user.id)).toBe(1);
  });
  it("rejects an edit that takes another invoice's number", async () => {
    const user = await makeUser();
    await create(user.id, 1);
    const { id } = await create(user.id, 2);
    await expect(updateInvoice(user.id, id, invoiceInput({ number: "INV-0001" }))).rejects.toMatchObject({ code: "DUPLICATE_NUMBER" });
  });
  it("suggests the next free number", async () => {
    const user = await makeUser();
    const now = new Date("2026-12-25T06:00:00Z");
    expect(await suggestInvoiceNumber(user.id, now)).toBe("INV-0001");
    await create(user.id, 42);
    await create(user.id, 41);
    expect(await suggestInvoiceNumber(user.id, now)).toBe("INV-0043");
  });
  it("never suggests a number that saving would refuse", async () => {
    const user = await makeUser();
    for (const number of ["inv-0002", "INV-0001"]) await createInvoice(user.id, invoiceInput({ number }), crypto.randomUUID());
    const number = await suggestInvoiceNumber(user.id, new Date("2026-12-25T06:00:00Z"));
    expect(number).toBe("INV-0003");
    await createInvoice(user.id, invoiceInput({ number }), crypto.randomUUID());
  });
});

describe("monthly quota", () => {
  it("stops a free user at the sixth invoice", async () => {
    const user = await makeUser();
    for (let n = 1; n <= 5; n++) await create(user.id, n);
    await expect(create(user.id, 6)).rejects.toMatchObject({ status: 403, code: "QUOTA_EXCEEDED" });
    expect(await db.invoice.count({ where: { userId: user.id } })).toBe(5);
  });
  it("cannot be overshot by 20 simultaneous requests", async () => {
    const user = await makeUser();
    const { ok, codes } = await outcomes(Array.from({ length: 20 }, (_, i) => create(user.id, i + 1)));
    expect(ok).toBe(5);
    expect(codes).toHaveLength(15);
    expect(new Set(codes)).toEqual(new Set(["QUOTA_EXCEEDED"]));
    expect(await db.invoice.count({ where: { userId: user.id } })).toBe(5);
    expect(await getUsage(db, user.id)).toBe(5);
  });
  it("is not used up by edits and not returned by deletes", async () => {
    const user = await makeUser();
    const { id } = await create(user.id, 1);
    await updateInvoice(user.id, id, invoiceInput({ notes: "Changed" }));
    expect(await getUsage(db, user.id)).toBe(1);
    await deleteInvoice(user.id, id);
    expect(await getUsage(db, user.id)).toBe(1);
  });
  it("counts a new number on an issued invoice once, and no other edit", async () => {
    const user = await makeUser();
    const { id } = await create(user.id, 1);
    const edit = async (changes: Record<string, unknown>) => { await updateInvoice(user.id, id, invoiceInput(changes)); return getUsage(db, user.id); };
    expect(await edit({ number: "INV-0002" })).toBe(2);
    expect(await edit({ number: "INV-0002" })).toBe(2);
    expect(await edit({ number: "inv-0002", notes: "Changed", issueDate: "2026-12-01", items: [item({ unitPrice: "9" })] })).toBe(2);
    expect(await edit({ number: "inv-0002", status: "PAID" })).toBe(2);
    expect(await edit({ number: "INV-0003", status: "PAID" })).toBe(3);
  });
  it("refuses a new number at the limit, and still allows other edits", async () => {
    const user = await makeUser();
    const { id } = await create(user.id, 1);
    for (let n = 2; n <= 5; n++) await create(user.id, n);
    await expect(updateInvoice(user.id, id, invoiceInput({ number: "INV-0009", notes: "x" }))).rejects.toMatchObject({ status: 403, code: "QUOTA_EXCEEDED", fields: { number: expect.any(String) } });
    expect((await getInvoice(user.id, id)).input).toMatchObject({ number: "INV-0001", notes: "" });
    await updateInvoice(user.id, id, invoiceInput({ number: "INV-0001", notes: "Thanks" }));
    expect((await getInvoice(user.id, id)).input.notes).toBe("Thanks");
    expect(await getUsage(db, user.id)).toBe(5);
  });
  it("cannot be stepped around by going back to a draft", async () => {
    const user = await makeUser();
    const { id } = await create(user.id, 1);
    for (let n = 2; n <= 5; n++) await create(user.id, n);
    await setInvoiceStatus(user.id, id, "DRAFT");
    await updateInvoice(user.id, id, invoiceInput({ number: "INV-0009", status: "DRAFT" }));
    await expect(setInvoiceStatus(user.id, id, "ISSUED")).rejects.toMatchObject({ code: "QUOTA_EXCEEDED" });
    await expect(setInvoiceStatus(user.id, id, "PAID")).rejects.toMatchObject({ code: "QUOTA_EXCEEDED" });
    await expect(updateInvoice(user.id, id, invoiceInput({ number: "INV-0010" }))).rejects.toMatchObject({ code: "QUOTA_EXCEEDED" });
    // Under the number it already had, it goes out again for free.
    await updateInvoice(user.id, id, invoiceInput({ number: "INV-0001" }));
    expect(await getUsage(db, user.id)).toBe(5);
  });
  it("lets a draft change its number until it is issued", async () => {
    const user = await makeUser();
    const { id } = await create(user.id, 1, undefined, { status: "DRAFT" });
    for (const number of ["A-1", "A-2", "A-3"]) await updateInvoice(user.id, id, invoiceInput({ number, status: "DRAFT" }));
    await setInvoiceStatus(user.id, id, "ISSUED");
    expect(await getUsage(db, user.id)).toBe(1);
    await updateInvoice(user.id, id, invoiceInput({ number: "A-4" }));
    expect(await getUsage(db, user.id)).toBe(2);
  });
  it("costs nothing when the new number is refused", async () => {
    const user = await makeUser();
    const { id } = await create(user.id, 1);
    await create(user.id, 2);
    await expect(updateInvoice(user.id, id, invoiceInput({ number: "INV-0002" }))).rejects.toMatchObject({ code: "DUPLICATE_NUMBER" });
    expect(await getUsage(db, user.id)).toBe(2);
  });
  it("cannot be overshot by new invoices and new numbers at the same moment", async () => {
    const user = await makeUser();
    const ids = [(await create(user.id, 1)).id, (await create(user.id, 2)).id, (await create(user.id, 3)).id];
    const { ok, codes } = await outcomes([
      ...ids.flatMap((id, i) => [0, 1].map((n) => updateInvoice(user.id, id, invoiceInput({ number: `B-${i}${n}` })))),
      ...[11, 12, 13, 14].map((n) => create(user.id, n)),
    ]);
    expect(ok).toBe(2);
    expect(new Set(codes)).toEqual(new Set(["QUOTA_EXCEEDED"]));
    expect(await getUsage(db, user.id)).toBe(5);
  });
  it("does not count new numbers on Premium", async () => {
    const user = await makeUser();
    await makePremium(user.id);
    const { id } = await create(user.id, 1);
    for (let n = 2; n <= 8; n++) await updateInvoice(user.id, id, invoiceInput({ number: `INV-000${n}` }));
    expect(await getUsage(db, user.id)).toBe(1);
  });
  it("resets at midnight in India, not in UTC", async () => {
    const user = await makeUser();
    const before = new Date("2026-12-31T18:29:00Z");
    for (let n = 1; n <= 5; n++) await create(user.id, n, before);
    await expect(create(user.id, 6, before)).rejects.toMatchObject({ code: "QUOTA_EXCEEDED" });
    await expect(create(user.id, 6, new Date("2026-12-31T18:31:00Z"))).resolves.toMatchObject({ created: true });
  });
  it("counts a repeated request once, even in parallel", async () => {
    const user = await makeUser();
    const shared = key();
    const results = await Promise.all(Array.from({ length: 6 }, () => createInvoice(user.id, invoiceInput(), shared)));
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(await getUsage(db, user.id)).toBe(1);
  });
  it("does not limit Premium", async () => {
    const user = await makeUser();
    await makePremium(user.id);
    for (let n = 1; n <= 8; n++) await create(user.id, n);
    expect(await getUsage(db, user.id)).toBe(8);
  });
  it("applies again once Premium has expired, and keeps the old invoices", async () => {
    const user = await makeUser();
    const subscription = await makePremium(user.id);
    for (let n = 1; n <= 6; n++) await create(user.id, n);
    await db.subscription.update({ where: { id: subscription.id }, data: { status: "EXPIRED", currentPeriodEnd: new Date(Date.now() - 1000) } });
    await expect(create(user.id, 7)).rejects.toMatchObject({ code: "QUOTA_EXCEEDED" });
    expect((await listInvoices(user.id)).total).toBe(6);
  });
});

describe("templates", () => {
  it("keeps premium templates for Premium", async () => {
    const user = await makeUser();
    await expect(create(user.id, 1, undefined, { templateKey: "band" })).rejects.toMatchObject({ code: "PREMIUM_REQUIRED" });
    await expect(create(user.id, 1, undefined, { templateKey: "missing" })).rejects.toMatchObject({ code: "VALIDATION" });
    expect(await getUsage(db, user.id)).toBe(0);
    await makePremium(user.id);
    await expect(create(user.id, 1, undefined, { templateKey: "band" })).resolves.toMatchObject({ created: true });
  });
  it("lets a lapsed user edit an invoice without losing its template, but not switch to another", async () => {
    const user = await makeUser();
    const subscription = await makePremium(user.id);
    const { id } = await create(user.id, 1, undefined, { templateKey: "band" });
    await db.subscription.delete({ where: { id: subscription.id } });
    await updateInvoice(user.id, id, invoiceInput({ templateKey: "band", notes: "x" }));
    await expect(updateInvoice(user.id, id, invoiceInput({ templateKey: "ledger" }))).rejects.toMatchObject({ code: "PREMIUM_REQUIRED" });
  });
});

describe("lists and statistics", () => {
  it("searches, filters and pages", async () => {
    const user = await makeUser();
    await makePremium(user.id);
    for (let n = 1; n <= 22; n++) await create(user.id, n, undefined, { customer: { name: n % 2 ? "Mehta Stores" : "Iyer & Sons" }, status: n > 20 ? "PAID" : "ISSUED" });
    expect(await listInvoices(user.id)).toMatchObject({ total: 22, pages: 2, page: 1 });
    expect((await listInvoices(user.id, { page: 2 })).invoices).toHaveLength(2);
    expect((await listInvoices(user.id, { search: "iyer" })).total).toBe(11);
    expect((await listInvoices(user.id, { search: "0007" })).invoices[0]?.number).toBe("INV-0007");
    expect((await listInvoices(user.id, { status: "PAID" })).total).toBe(2);
    expect((await listInvoices(user.id, { from: "2027-01-01" })).total).toBe(0);
    expect((await recentCustomers(user.id)).map((c) => c.name).sort()).toEqual(["Iyer & Sons", "Mehta Stores"]);
  });
  it("sorts by amount, customer and due date, and finds what is overdue", async () => {
    const user = await makeUser();
    await create(user.id, 1, undefined, { items: [item({ unitPrice: "10" })], customer: { ...invoiceInput().customer, name: "Zed Traders" }, dueDate: "" });
    await create(user.id, 2, undefined, { items: [item({ unitPrice: "900" })], customer: { ...invoiceInput().customer, name: "Anand Stores" }, dueDate: "2026-12-12" });
    await create(user.id, 3, undefined, { items: [item({ unitPrice: "50" })], dueDate: "2199-01-01" });
    const numbers = async (filters: Parameters<typeof listInvoices>[1]) => (await listInvoices(user.id, filters)).invoices.map((row) => row.number.slice(-1)).join("");
    expect(await numbers({ sort: "amount" })).toBe("231");
    expect(await numbers({ sort: "customer", direction: "asc" })).toBe("231");
    // An invoice with no due date comes last either way.
    expect(await numbers({ sort: "due", direction: "asc" })).toBe("231");
    expect(await numbers({ sort: "due", direction: "desc" })).toBe("321");
    expect(await numbers({ status: "OVERDUE" })).toBe("2");
  });
});

describe("dashboard figures", () => {
  const now = new Date("2026-12-26T06:00:00Z");
  const december = readRange({ range: "month" }, "2026-12-26");
  it("adds up only issued and paid invoices, for one owner, inside the chosen dates", async () => {
    const [user, other] = [await makeUser(), await makeUser()];
    await create(user.id, 1);
    await create(user.id, 2, undefined, { status: "PAID" });
    await create(user.id, 3, undefined, { status: "DRAFT" });
    await create(user.id, 4, undefined, { status: "CANCELLED" });
    await create(user.id, 5, undefined, { issueDate: "2026-11-20", dueDate: "" });
    await create(other.id, 1);
    await create(other.id, 2, undefined, { status: "PAID" });
    // Paid at 00:30 on 20 December in India, which is still the 19th in UTC.
    await db.invoice.updateMany({ where: { status: "PAID" }, data: { paidAt: new Date("2026-12-19T19:00:00Z") } });
    const stats = await getInsights(user.id, december, now);
    expect(stats).toMatchObject({
      billed: { total: 708_000n, count: 2 }, billedBefore: { total: 354_000n, count: 1 }, collected: 354_000n, collectedBefore: 0n,
      paid: { total: 354_000n, count: 1 }, overdue: { total: 354_000n, count: 1 }, waiting: { total: 0n, count: 0 }, drafts: 1, cancelled: 1, undated: { count: 0 },
      gst: { taxable: 600_000n, cgst: 54_000n, sgst: 54_000n, igst: 0n },
      customers: [{ name: "Mehta Stores", total: 708_000n, count: 2, due: 354_000n }],
    });
    expect(stats.series).toHaveLength(26);
    expect(stats.series.filter((row) => row.count || row.collected)).toEqual([
      { key: "2026-12-10", invoiced: 708_000n, count: 2, collected: 0n }, { key: "2026-12-20", invoiced: 0n, count: 0, collected: 354_000n },
    ]);
    expect(await getOutstanding(user.id, now)).toEqual({ upcoming: { total: 354_000n, count: 1 }, overdue: { total: 354_000n, count: 1 } });
  });
  it("says how much was marked paid before payment dates were kept", async () => {
    const user = await makeUser();
    await create(user.id, 1, undefined, { status: "PAID" });
    await db.invoice.updateMany({ data: { paidAt: null } });
    expect(await getInsights(user.id, december, now)).toMatchObject({ collected: 0n, undated: { total: 354_000n, count: 1 } });
  });
  it("returns zeros, not gaps, for an account with nothing", async () => {
    const user = await makeUser();
    const stats = await getInsights(user.id, readRange({}, "2026-12-26"), now);
    expect(stats).toMatchObject({ billed: { total: 0n, count: 0 }, customers: [] });
    expect(stats.series.map((row) => row.key)).toEqual(["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
  });
});

describe("database rules", () => {
  it("refuses a tax total that does not match its parts", async () => {
    const user = await makeUser();
    const { id } = await create(user.id, 1);
    await expect(db.invoice.update({ where: { id }, data: { taxTotal: "1" } })).rejects.toThrow();
  });
  it("refuses a second live subscription", async () => {
    const user = await makeUser();
    await makePremium(user.id);
    await expect(makePremium(user.id)).rejects.toThrow();
    await expect(makePremium(user.id, undefined, { status: "CANCELLED" })).resolves.toBeTruthy();
  });
  it("removes everything a deleted user owned", async () => {
    const user = await makeUser();
    await create(user.id, 1);
    await db.user.delete({ where: { id: user.id } });
    expect([await db.invoice.count(), await db.invoiceItem.count(), await db.invoiceUsage.count()]).toEqual([0, 0, 0]);
  });
});
