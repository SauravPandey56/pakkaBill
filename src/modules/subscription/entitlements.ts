import "server-only";
import { PLANS, type PlanEntitlements, type PlanKey } from "@/config/plans";
import type { Subscription } from "@/generated/prisma/client";
import type { Db } from "@/lib/db";

const DAY = 86_400_000;
/** Razorpay retries a failed renewal over about three days; access continues while it does. */
export const RENEWAL_GRACE_DAYS = 3;

export interface Entitlements extends PlanEntitlements {
  plan: PlanKey;
  /** End of the paid period, before any renewal grace. */
  paidUntil: Date | null;
}

type PeriodFields = Pick<Subscription, "status" | "currentPeriodEnd" | "cancelAtPeriodEnd">;

/** Whether a subscription grants Premium at this moment. Expiry needs no scheduled job. */
export function grantsPremium(subscription: PeriodFields, now: Date = new Date()): boolean {
  const end = subscription.currentPeriodEnd?.getTime();
  if (!end) return false; // Never charged.
  const renewing = (subscription.status === "ACTIVE" || subscription.status === "PENDING") && !subscription.cancelAtPeriodEnd;
  return now.getTime() < end + (renewing ? RENEWAL_GRACE_DAYS * DAY : 0);
}

/** The only source of truth for what an account may do. Never accept this from a client. */
export async function getEntitlements(db: Db, userId: string, now: Date = new Date()): Promise<Entitlements> {
  const candidates = await db.subscription.findMany({
    where: { userId, currentPeriodEnd: { gt: new Date(now.getTime() - RENEWAL_GRACE_DAYS * DAY) } },
    select: { status: true, currentPeriodEnd: true, cancelAtPeriodEnd: true },
    orderBy: { currentPeriodEnd: "desc" },
  });
  const active = candidates.find((subscription) => grantsPremium(subscription, now));
  return active
    ? { ...PLANS.PREMIUM, plan: "PREMIUM", paidUntil: active.currentPeriodEnd }
    : { ...PLANS.FREE, plan: "FREE", paidUntil: null };
}
