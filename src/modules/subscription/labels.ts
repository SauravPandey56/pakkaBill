import type { PaymentStatus, SubscriptionStatus } from "@/generated/prisma/enums";
import { formatInstant } from "@/lib/dates";
import { formatINR } from "@/lib/money";

type Tone = "neutral" | "good" | "warn" | "bad";

export const SUBSCRIPTION_LABELS: Record<SubscriptionStatus, [string, Tone]> = {
  CREATED: ["Not paid yet", "neutral"], AUTHENTICATED: ["Payment approved, first charge due", "warn"], ACTIVE: ["Active", "good"],
  PENDING: ["Renewal being retried", "warn"], HALTED: ["Stopped after failed renewals", "bad"], PAUSED: ["Paused", "warn"],
  CANCELLED: ["Cancelled", "neutral"], COMPLETED: ["Completed", "neutral"], EXPIRED: ["Expired", "neutral"],
};

const METHODS: Record<string, string> = { upi: "UPI", card: "Card", netbanking: "Net banking", wallet: "Wallet", emandate: "Bank mandate", nach: "Bank mandate" };
/** Razorpay's word for how someone paid, in plain words. */
export const methodLabel = (method: string | null): string => (method ? METHODS[method] ?? method : "Not given");

/** What has been paid back of a payment, or null. */
export const refundNote = ({ status, refundedPaise, refundedAt }: { status: PaymentStatus; refundedPaise: number; refundedAt: Date | null }): string | null =>
  refundedAt && `${status === "REFUNDED" ? "In full" : `${formatINR(BigInt(refundedPaise))} refunded`}, ${formatInstant(refundedAt)}`;

export const PAYMENT_LABELS: Record<PaymentStatus, [string, Tone]> = {
  CREATED: ["Started", "neutral"], AUTHORIZED: ["Waiting for the bank", "warn"], CAPTURED: ["Paid", "good"], FAILED: ["Failed", "bad"], REFUNDED: ["Refunded", "neutral"],
};
