import "server-only";
import { z } from "zod";
import type { PaymentStatus, Prisma, SubscriptionStatus, UserRole, UserStatus } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { AppError, notFound } from "@/lib/errors";
import { pageOf, searchOf } from "@/lib/paging";
import { RENEWAL_GRACE_DAYS } from "@/modules/subscription/entitlements";
import { syncSubscription } from "@/modules/subscription/service";
import { auditWhere, type AuditGroup } from "./audit-labels";

const PAGE_SIZE = 25;
const GRACE_MS = RENEWAL_GRACE_DAYS * 86_400_000;

/** SQL form of grantsPremium() in the entitlements module. */
export const premiumNow = (now = new Date()): Prisma.SubscriptionWhereInput => ({
  OR: [
    { currentPeriodEnd: { gt: now } },
    { status: { in: ["ACTIVE", "PENDING"] }, cancelAtPeriodEnd: false, currentPeriodEnd: { gt: new Date(now.getTime() - GRACE_MS) } },
  ],
});

export async function getAdminStats() {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [users, premium, renewing, ending, captured, failed, invoices] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { subscriptions: { some: premiumNow() } } }),
    db.subscription.aggregate({ where: { AND: [premiumNow(), { status: { in: ["ACTIVE", "PENDING"] }, cancelAtPeriodEnd: false }] }, _sum: { amountPaise: true }, _count: true }),
    db.subscription.count({ where: { cancelAtPeriodEnd: true, currentPeriodEnd: { gt: new Date() } } }),
    db.payment.aggregate({ where: { status: "CAPTURED", paidAt: { gte: since } }, _sum: { amountPaise: true, refundedPaise: true }, _count: true }),
    db.payment.count({ where: { status: "FAILED", createdAt: { gte: since } } }),
    db.invoice.count(),
  ]);
  return {
    users, premium, free: users - premium, renewing: renewing._count, ending, invoices,
    /** Subscriptions that will renew, each at the price it was sold for. */
    mrrPaise: BigInt(renewing._sum.amountPaise ?? 0),
    capturedPaise: BigInt((captured._sum.amountPaise ?? 0) - (captured._sum.refundedPaise ?? 0)), capturedCount: captured._count, failed,
  };
}

const paged = (total: number, page: number) => ({ total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) });

export async function listUsers(filters: { search?: string; plan?: "free" | "premium"; page?: number }) {
  const page = pageOf(filters.page);
  const search = searchOf(filters.search);
  const where: Prisma.UserWhereInput = {
    ...(search && { OR: [{ email: { contains: search, mode: "insensitive" } }, { name: { contains: search, mode: "insensitive" } }] }),
    ...(filters.plan && { subscriptions: { [filters.plan === "premium" ? "some" : "none"]: premiumNow() } }),
  };
  const [rows, total] = await Promise.all([
    db.user.findMany({
      where, orderBy: { createdAt: "desc" }, take: PAGE_SIZE, skip: (page - 1) * PAGE_SIZE,
      select: {
        id: true, email: true, name: true, role: true, status: true, createdAt: true, lastLoginAt: true,
        _count: { select: { invoices: true } }, subscriptions: { where: premiumNow(), select: { id: true }, take: 1 },
      },
    }),
    db.user.count({ where }),
  ]);
  return { ...paged(total, page), users: rows.map(({ subscriptions, _count, ...user }) => ({ ...user, invoices: _count.invoices, premium: subscriptions.length > 0 })) };
}

export async function listSubscriptions(filters: { status?: SubscriptionStatus; page?: number }) {
  const page = pageOf(filters.page);
  const where = { status: filters.status };
  const [subscriptions, total] = await Promise.all([
    db.subscription.findMany({ where, orderBy: { createdAt: "desc" }, take: PAGE_SIZE, skip: (page - 1) * PAGE_SIZE, include: { user: { select: { email: true } } } }),
    db.subscription.count({ where }),
  ]);
  return { ...paged(total, page), subscriptions };
}

export async function listPayments(filters: { status?: PaymentStatus; page?: number }) {
  const page = pageOf(filters.page);
  const where = { status: filters.status };
  const [payments, total] = await Promise.all([
    db.payment.findMany({ where, orderBy: { createdAt: "desc" }, take: PAGE_SIZE, skip: (page - 1) * PAGE_SIZE, include: { user: { select: { email: true } } } }),
    db.payment.count({ where }),
  ]);
  return { ...paged(total, page), payments };
}

export async function listAuditLogs(filters: { group?: AuditGroup; page?: number } = {}) {
  const page = pageOf(filters.page);
  const where = filters.group ? auditWhere(filters.group) : {};
  const [logs, total] = await Promise.all([
    db.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, take: PAGE_SIZE, skip: (page - 1) * PAGE_SIZE, include: { actor: { select: { email: true } } } }),
    db.auditLog.count({ where }),
  ]);
  const people = await db.user.findMany({ where: { id: { in: logs.filter((log) => log.targetType === "User").map((log) => log.targetId) } }, select: { id: true, email: true } });
  const emails = new Map(people.map((user) => [user.id, user.email]));
  return { ...paged(total, page), logs: logs.map((log) => ({ ...log, targetEmail: emails.get(log.targetId) })) };
}

export const adminUserAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("suspend") }),
  z.object({ action: z.literal("reactivate") }),
  z.object({ action: z.literal("sign_out") }),
  z.object({ action: z.literal("set_role"), role: z.enum(["USER", "ADMIN"]) }),
]);

export async function applyUserAction(actorId: string, userId: string, input: z.infer<typeof adminUserAction>): Promise<void> {
  if (userId === actorId) throw new AppError(409, "OWN_ACCOUNT", "Another admin has to change your own account.");
  await db.$transaction(async (tx) => {
    // Locks every admin as well, so two admins acting on each other go one after the other and one always remains.
    const locked = await tx.$queryRaw<{ id: string; role: UserRole; status: UserStatus }[]>`
      SELECT "id", "role"::text AS "role", "status"::text AS "status" FROM "User"
      WHERE "id" = ${userId} OR "role" = 'ADMIN' ORDER BY "id" FOR UPDATE`;
    const actor = locked.find((row) => row.id === actorId);
    if (actor?.role !== "ADMIN" || actor.status !== "ACTIVE") throw new AppError(403, "FORBIDDEN", "You do not have access to this.");
    const user = locked.find((row) => row.id === userId);
    if (!user) throw notFound("That user");
    if (input.action === "suspend") await tx.user.update({ where: { id: userId }, data: { status: "SUSPENDED" } });
    if (input.action === "reactivate") await tx.user.update({ where: { id: userId }, data: { status: "ACTIVE" } });
    if (input.action === "set_role") await tx.user.update({ where: { id: userId }, data: { role: input.role } });
    // Reactivation is the only change that should leave existing sessions alone.
    if (input.action !== "reactivate") await tx.session.deleteMany({ where: { userId } });
    await audit(tx, { actorId, action: `admin.user.${input.action}`, targetType: "User", targetId: userId, metadata: { before: { role: user.role, status: user.status }, ...("role" in input && { role: input.role }) } });
  });
}

export async function adminSyncSubscription(actorId: string, id: string): Promise<void> {
  const subscription = await db.subscription.findUnique({ where: { id } });
  if (!subscription) throw notFound("That subscription");
  // Written first: an admin's request is on record even if the payment provider then fails.
  await audit(db, { actorId, action: "admin.subscription.sync", targetType: "Subscription", targetId: id });
  await syncSubscription(subscription);
}
