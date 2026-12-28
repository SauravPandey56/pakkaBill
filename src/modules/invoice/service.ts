import "server-only";
import { Prisma, type InvoiceStatus } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { dateColumnToIso, financialYear, todayInIndia } from "@/lib/dates";
import { getDb, uniqueViolation, type Db, type Tx } from "@/lib/db";
import { AppError, notFound } from "@/lib/errors";
import { paiseToDecimal, parseDecimal } from "@/lib/money";
import { isId, pageOf, searchOf } from "@/lib/paging";
import {
  gstInput, type CustomerInput, type InvoiceInput, type PaymentInput, type SellerInput,
} from "@/modules/documents/schema";
import { calculateGst, type GstResult } from "@/modules/gst/engine";
import { parseRate } from "@/modules/gst/rates";
import { getEntitlements } from "@/modules/subscription/entitlements";
import { isIssued, issuesNewNumber, nextNumber } from "./numbering";
import { consumeInvoiceQuota } from "./quota";

/** Every function takes the owner's id and filters on it. There is no unscoped read of an invoice. */

const PAGE_SIZE = 20;
const withItems = { items: { orderBy: { position: "asc" } } } as const;
type InvoiceRow = Prisma.InvoiceGetPayload<{ include: typeof withItems }>;

const dateColumn = (iso: string) => new Date(`${iso}T00:00:00Z`);

function invoiceColumns(input: InvoiceInput) {
  const gst = gstInput(input);
  const { lines, totals } = calculateGst(gst);
  const money = paiseToDecimal;
  return {
    data: {
      number: input.number,
      financialYear: financialYear(input.issueDate),
      issueDate: dateColumn(input.issueDate),
      dueDate: input.dueDate ? dateColumn(input.dueDate) : null,
      status: input.status,
      templateKey: input.templateKey,
      taxMode: input.taxMode,
      pricesIncludeTax: input.pricesIncludeTax,
      roundOff: input.roundOff,
      supplyType: gst.supplyType,
      placeOfSupply: input.placeOfSupply,
      seller: input.seller,
      customer: input.customer,
      payment: input.payment,
      customerName: input.customer.name,
      paymentTerms: input.paymentTerms || null,
      notes: input.notes || null,
      signatoryName: input.signatoryName || null,
      subtotal: money(totals.subtotal),
      discountTotal: money(totals.discount),
      taxableTotal: money(totals.taxable),
      cgstTotal: money(totals.cgst),
      sgstTotal: money(totals.sgst),
      igstTotal: money(totals.igst),
      taxTotal: money(totals.tax),
      roundOffAmount: money(totals.roundOff),
      grandTotal: money(totals.grandTotal),
    },
    items: input.items.map((item, position) => {
      const line = lines[position]!;
      return {
        position,
        name: item.name,
        description: item.description || null,
        hsnSac: item.hsnSac || null,
        unit: item.unit || null,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discountType: item.discountType,
        discountValue: item.discountValue,
        treatment: item.treatment,
        gstRate: item.gstRate,
        discount: money(line.discount),
        taxable: money(line.taxable),
        cgst: money(line.cgst),
        sgst: money(line.sgst),
        igst: money(line.igst),
        total: money(line.total),
      };
    }),
  };
}

async function assertTemplateAllowed(client: Db, key: string, premiumTemplates: boolean) {
  const template = await client.invoiceTemplate.findUnique({ where: { key } });
  if (!template?.active) throw new AppError(422, "VALIDATION", "Choose a template from the list.", { templateKey: "Choose a template from the list" });
  if (template.tier === "PREMIUM" && !premiumTemplates) {
    throw new AppError(403, "PREMIUM_REQUIRED", `The ${template.name} template is part of Premium.`, { templateKey: "This template is part of Premium" });
  }
}

const duplicateNumber = (number: string) => new AppError(409, "DUPLICATE_NUMBER",
  `You already have an invoice numbered ${number} in this financial year.`, { number: "Already used in this financial year" });

/** The unique index tells inv-1 from INV-1. A customer or a tax officer does not. */
async function assertNumberFree(tx: Tx, userId: string, data: { number: string; financialYear: string }, exceptId?: string) {
  // One save at a time for each owner, until this one is done. Otherwise two could both find the number free.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`;
  const same = await tx.invoice.findFirst({
    where: { userId, financialYear: data.financialYear, number: { equals: data.number, mode: "insensitive" }, id: exceptId && { not: exceptId } }, select: { id: true },
  });
  if (same) throw duplicateNumber(data.number);
}

/** What happened to an invoice that had been issued. Names and contact details stay out of the trail. */
const invoiceAudit = (tx: Tx, userId: string, action: string, id: string, metadata: Prisma.InputJsonObject) =>
  audit(tx, { actorId: userId, action: `invoice.${action}`, targetType: "Invoice", targetId: id, metadata });

interface LockedInvoice { templateKey: string; status: InvoiceStatus; number: string; issuedNumber: string | null; grandTotal: string }

/** Locks the invoice, so that changes to it apply one after the other. */
async function lockInvoice(tx: Tx, userId: string, id: string): Promise<LockedInvoice> {
  const [current] = await tx.$queryRaw<LockedInvoice[]>`
    SELECT "templateKey", "status"::text AS "status", "number", "issuedNumber", "grandTotal"::text AS "grandTotal"
    FROM "Invoice" WHERE "id" = ${id} AND "userId" = ${userId} FOR UPDATE`;
  if (!current) throw notFound("That invoice");
  return current;
}

/**
 * The number to remember an invoice by. On Free, issuing it under another one takes an invoice from the quota.
 * Call it before `assertNumberFree`: every save takes its locks in that order, so two never wait for each other.
 */
async function issueNumber(tx: Tx, userId: string, { issuedNumber }: LockedInvoice, next: { number: string; status: InvoiceStatus }): Promise<string | null> {
  if (issuesNewNumber(issuedNumber, next)) {
    const { monthlyInvoiceLimit } = await getEntitlements(tx, userId);
    if (monthlyInvoiceLimit !== null) await consumeInvoiceQuota(tx, userId, monthlyInvoiceLimit, undefined, issuedNumber);
  }
  return isIssued(next.status) ? next.number : issuedNumber;
}

/** When the money came in, for the collection charts. Kept while an invoice stays paid. */
const paidAt = (next: InvoiceStatus, current?: InvoiceStatus) => (next !== "PAID" ? null : current === "PAID" ? undefined : new Date());

/**
 * Creates an invoice and takes it from the monthly quota in one transaction.
 * Repeating a call with the same idempotency key returns the first invoice.
 */
export async function createInvoice(userId: string, input: InvoiceInput, idempotencyKey: string, now: Date = new Date()): Promise<{ id: string; created: boolean }> {
  const db = await getDb();
  const { data, items } = invoiceColumns(input);
  const byKey = { userId_idempotencyKey: { userId, idempotencyKey } };
  try {
    return await db.$transaction(async (tx) => {
      const existing = await tx.invoice.findUnique({ where: byKey, select: { id: true } });
      if (existing) return { id: existing.id, created: false };
      const entitlements = await getEntitlements(tx, userId, now);
      await assertTemplateAllowed(tx, input.templateKey, entitlements.premiumTemplates);
      // Holds this user's usage row, so their other new invoices wait here until this one is saved.
      await consumeInvoiceQuota(tx, userId, entitlements.monthlyInvoiceLimit, now);
      await assertNumberFree(tx, userId, data);
      const invoice = await tx.invoice.create({
        data: { ...data, issuedNumber: isIssued(input.status) ? input.number : null, paidAt: paidAt(input.status), userId, idempotencyKey, items: { create: items } }, select: { id: true },
      });
      return { id: invoice.id, created: true };
    });
  } catch (error) {
    const violated = uniqueViolation(error);
    if (!violated && !(error instanceof AppError)) throw error;
    // Two identical requests raced: the loser, which met the winner's number or its quota, returns the winner's invoice.
    const winner = await db.invoice.findUnique({ where: byKey, select: { id: true } });
    if (winner) return { id: winner.id, created: false };
    throw violated ? duplicateNumber(input.number) : error;
  }
}

export async function updateInvoice(userId: string, id: string, input: InvoiceInput): Promise<void> {
  const db = await getDb();
  const { data, items } = invoiceColumns(input);
  try {
    await db.$transaction(async (tx) => {
      const current = await lockInvoice(tx, userId, id);
      if (current.status === "CANCELLED") throw new AppError(409, "CANCELLED", "A cancelled invoice cannot be edited.");
      // An invoice made while on Premium keeps its template after the plan ends.
      if (input.templateKey !== current.templateKey) {
        await assertTemplateAllowed(tx, input.templateKey, (await getEntitlements(tx, userId)).premiumTemplates);
      }
      const issuedNumber = await issueNumber(tx, userId, current, input);
      await assertNumberFree(tx, userId, data, id);
      await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
      await tx.invoice.update({ where: { id, userId }, data: { ...data, issuedNumber, paidAt: paidAt(input.status, current.status), items: { create: items } } });
      if (current.status !== "DRAFT") {
        await invoiceAudit(tx, userId, "changed", id, {
          before: { number: current.number, status: current.status, total: current.grandTotal }, after: { number: data.number, status: data.status, total: data.grandTotal },
        });
      }
    });
  } catch (error) {
    if (uniqueViolation(error)) throw duplicateNumber(input.number);
    throw error;
  }
}

export async function setInvoiceStatus(userId: string, id: string, status: InvoiceStatus): Promise<void> {
  const db = await getDb();
  await db.$transaction(async (tx) => {
    const current = await lockInvoice(tx, userId, id);
    if (current.status === "CANCELLED") throw new AppError(409, "CANCELLED", "A cancelled invoice cannot change status.");
    if (current.status === status) return;
    const issuedNumber = await issueNumber(tx, userId, current, { number: current.number, status });
    await tx.invoice.update({ where: { id, userId }, data: { status, issuedNumber, paidAt: paidAt(status, current.status) } });
    await invoiceAudit(tx, userId, "status", id, { number: current.number, before: current.status, after: status });
  });
}

/** Deleting does not give quota back: InvoiceUsage is never decremented. */
export async function deleteInvoice(userId: string, id: string): Promise<void> {
  const db = await getDb();
  await db.$transaction(async (tx) => {
    const { number, status, grandTotal } = await lockInvoice(tx, userId, id);
    await tx.invoice.delete({ where: { id, userId } });
    if (status !== "DRAFT") await invoiceAudit(tx, userId, "deleted", id, { number, status, total: grandTotal });
  });
}

const toPaise = (value: Prisma.Decimal): bigint => {
  const plain = value.toFixed(2);
  return plain.startsWith("-") ? -parseDecimal(plain.slice(1), 2)! : parseDecimal(plain, 2)!;
};

/** Rebuilds the form values and the stored results. Issued amounts are never recalculated. */
function hydrate(row: InvoiceRow): { id: string; input: InvoiceInput; result: GstResult; issuedNumber: string | null; updatedAt: Date } {
  const input: InvoiceInput = {
    number: row.number,
    issueDate: dateColumnToIso(row.issueDate),
    dueDate: row.dueDate ? dateColumnToIso(row.dueDate) : "",
    status: row.status,
    templateKey: row.templateKey,
    taxMode: row.taxMode,
    pricesIncludeTax: row.pricesIncludeTax,
    roundOff: row.roundOff,
    placeOfSupply: row.placeOfSupply,
    seller: row.seller as SellerInput,
    customer: row.customer as CustomerInput,
    payment: row.payment as PaymentInput,
    paymentTerms: row.paymentTerms ?? "",
    notes: row.notes ?? "",
    signatoryName: row.signatoryName ?? "",
    items: row.items.map((item) => ({
      name: item.name,
      description: item.description ?? "",
      hsnSac: item.hsnSac ?? "",
      unit: item.unit ?? "",
      quantity: item.quantity.toString(),
      unitPrice: item.unitPrice.toFixed(2),
      discountType: item.discountType,
      discountValue: item.discountValue.toString(),
      treatment: item.treatment,
      gstRate: item.gstRate.toString(),
    })),
  };
  const result: GstResult = {
    lines: row.items.map((item) => {
      const [cgst, sgst, igst, taxable, discount] = [item.cgst, item.sgst, item.igst, item.taxable, item.discount].map(toPaise) as [bigint, bigint, bigint, bigint, bigint];
      const tax = cgst + sgst + igst;
      const total = toPaise(item.total);
      return {
        cgst, sgst, igst, taxable, discount, tax, total,
        gross: (row.pricesIncludeTax ? total : taxable) + discount,
        rate: row.taxMode === "GST" && item.treatment === "TAXABLE" ? parseRate(item.gstRate.toString())! : 0n,
      };
    }),
    totals: {
      subtotal: toPaise(row.subtotal), discount: toPaise(row.discountTotal), taxable: toPaise(row.taxableTotal),
      cgst: toPaise(row.cgstTotal), sgst: toPaise(row.sgstTotal), igst: toPaise(row.igstTotal),
      tax: toPaise(row.taxTotal), roundOff: toPaise(row.roundOffAmount), grandTotal: toPaise(row.grandTotal),
    },
  };
  return { id: row.id, input, result, issuedNumber: row.issuedNumber, updatedAt: row.updatedAt };
}

export async function getInvoice(userId: string, id: string) {
  const db = await getDb();
  const row = isId(id) && await db.invoice.findFirst({ where: { id, userId }, include: withItems });
  if (!row) throw notFound("That invoice");
  return hydrate(row);
}

export const INVOICE_SORTS = { date: "issueDate", due: "dueDate", customer: "customerName", amount: "grandTotal" } as const;

export interface InvoiceFilters {
  search?: string;
  /** Overdue is not stored: it is an unpaid invoice whose due date has passed. */
  status?: InvoiceStatus | "OVERDUE";
  from?: string;
  to?: string;
  page?: number;
  sort?: keyof typeof INVOICE_SORTS;
  direction?: "asc" | "desc";
}

export async function listInvoices(userId: string, filters: InvoiceFilters = {}) {
  const db = await getDb();
  const page = pageOf(filters.page);
  const search = searchOf(filters.search);
  const where: Prisma.InvoiceWhereInput = {
    userId,
    ...(filters.status === "OVERDUE" ? { status: "ISSUED", dueDate: { lt: dateColumn(todayInIndia()) } } : { status: filters.status }),
    ...(search && {
      OR: [
        { number: { contains: search, mode: "insensitive" } },
        { customerName: { contains: search, mode: "insensitive" } },
      ],
    }),
    ...((filters.from || filters.to) && {
      issueDate: { gte: filters.from ? dateColumn(filters.from) : undefined, lte: filters.to ? dateColumn(filters.to) : undefined },
    }),
  };
  const { sort = "date", direction = "desc" } = filters;
  const [rows, total] = await Promise.all([
    db.invoice.findMany({
      where,
      orderBy: [{ [INVOICE_SORTS[sort]]: sort === "due" ? { sort: direction, nulls: "last" } : direction }, { createdAt: "desc" }],
      take: PAGE_SIZE,
      skip: (page - 1) * PAGE_SIZE,
      select: { id: true, number: true, customerName: true, issueDate: true, dueDate: true, status: true, grandTotal: true },
    }),
    db.invoice.count({ where }),
  ]);
  return {
    page,
    pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    total,
    invoices: rows.map((row) => ({
      id: row.id,
      number: row.number,
      customerName: row.customerName,
      issueDate: dateColumnToIso(row.issueDate),
      dueDate: row.dueDate ? dateColumnToIso(row.dueDate) : null,
      status: row.status,
      grandTotal: row.grandTotal.toFixed(2),
    })),
  };
}
export type InvoiceListItem = Awaited<ReturnType<typeof listInvoices>>["invoices"][number];

/** The next free number in the current financial year, continuing the most recent invoice. */
export async function suggestInvoiceNumber(userId: string, now: Date = new Date()): Promise<string> {
  const db = await getDb();
  const year = financialYear(todayInIndia(now));
  const [latest, profile] = await Promise.all([
    db.invoice.findFirst({ where: { userId, financialYear: year }, orderBy: { createdAt: "desc" }, select: { number: true } }),
    db.businessProfile.findUnique({ where: { userId }, select: { invoicePrefix: true } }),
  ]);
  let candidate = (latest && nextNumber(latest.number)) ?? `${profile?.invoicePrefix ?? "INV-"}0001`;
  // Skip numbers taken out of order. Bounded: after that the user picks one.
  for (let i = 0; i < 50; i++) {
    const taken = await db.invoice.findFirst({ where: { userId, financialYear: year, number: { equals: candidate, mode: "insensitive" } }, select: { id: true } });
    if (!taken) return candidate;
    candidate = nextNumber(candidate) ?? candidate;
  }
  return candidate;
}

/** The latest details used for each customer, for autofill. */
export async function recentCustomers(userId: string): Promise<CustomerInput[]> {
  const db = await getDb();
  // The database picks one row for each customer. Prisma's own "distinct" would load every invoice first.
  const rows = await db.$queryRaw<{ customer: CustomerInput }[]>`
    SELECT "customer" FROM (
      SELECT DISTINCT ON ("customerName") "customer", "createdAt" FROM "Invoice" WHERE "userId" = ${userId} ORDER BY "customerName", "createdAt" DESC
    ) AS "latest" ORDER BY "createdAt" DESC LIMIT 50`;
  return rows.map((row) => row.customer);
}

export async function listTemplates() {
  const db = await getDb();
  return db.invoiceTemplate.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" }, select: { key: true, name: true, description: true, tier: true } });
}
export type TemplateOption = Awaited<ReturnType<typeof listTemplates>>[number];
