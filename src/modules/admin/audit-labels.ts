import type { Prisma } from "@/generated/prisma/client";

type Tone = "neutral" | "good" | "warn" | "bad";

/** Plain words for the actions written to the audit log. An action without a line here is shown by its own name. */
const LABELS: Record<string, [string, Tone]> = {
  "admin.login": ["Admin logged in", "neutral"],
  "admin.login_failed": ["Failed admin login", "bad"],
  "admin.bootstrap": ["First admin created", "warn"],
  "admin.role.grant_from_server": ["Admin access given from the server", "warn"],
  "admin.username.set_from_server": ["Admin username set from the server", "warn"],
  "admin.password.reset_from_server": ["Admin password reset from the server", "warn"],
  "admin.user.suspend": ["Account suspended", "warn"],
  "admin.user.reactivate": ["Account reactivated", "neutral"],
  "admin.user.sign_out": ["Signed out everywhere", "neutral"],
  "admin.user.set_role": ["Role changed", "warn"],
  "admin.subscription.sync": ["Subscription refreshed", "neutral"],
  "account.password_changed": ["Password changed", "neutral"],
  "account.password_reset": ["Password reset by email", "neutral"],
  "account.google_linked": ["Google connected", "neutral"],
  "account.google_unlinked": ["Google disconnected", "neutral"],
  "payment.bad_signature": ["Forged payment refused", "bad"],
  "payment.amount_mismatch": ["Payment of the wrong amount", "bad"],
  "payment.captured": ["Payment received", "good"],
  "payment.failed": ["Payment failed", "bad"],
  "payment.refunded": ["Payment refunded in full", "neutral"],
  "payment.partly_refunded": ["Payment refunded in part", "neutral"],
  "payment.refund_failed": ["Refund failed at Razorpay", "bad"],
  "payment.refund_email_failed": ["Refund email not sent", "bad"],
  "payment.authorized": ["Payment waiting for the bank", "neutral"],
  "subscription.created": ["Checkout opened", "neutral"],
  "subscription.status": ["Subscription status changed", "neutral"],
  "subscription.period_paid": ["Premium month paid", "good"],
  "subscription.cancel_requested": ["Cancellation asked for", "neutral"],
  "subscription.ended_by_refund": ["Premium ended by a full refund", "warn"],
  "subscription.cancel_failed": ["Renewal not stopped: cancel it in Razorpay", "bad"],
  "invoice.changed": ["Issued invoice edited", "neutral"],
  "invoice.status": ["Invoice status changed", "neutral"],
  "invoice.deleted": ["Issued invoice deleted", "warn"],
};
export const auditLabel = (action: string): [string, Tone] => LABELS[action] ?? [action, "neutral"];

export const AUDIT_GROUPS = { admin: "Admin actions", security: "Security", billing: "Billing", invoices: "Invoices" } as const;
export type AuditGroup = keyof typeof AUDIT_GROUPS;

const SECURITY = ["admin.login", "admin.login_failed", "admin.bootstrap", "admin.role.grant_from_server", "admin.username.set_from_server", "admin.password.reset_from_server", "payment.bad_signature", "payment.amount_mismatch"];
const startsWith = (...prefixes: string[]): Prisma.AuditLogWhereInput => ({ OR: prefixes.map((prefix) => ({ action: { startsWith: prefix } })) });

export const auditWhere = (group: AuditGroup): Prisma.AuditLogWhereInput => ({
  // Logins and access from the server are listed under security, not twice.
  admin: { ...startsWith("admin."), NOT: { action: { in: SECURITY } } },
  security: { OR: [{ action: { in: SECURITY } }, { action: { startsWith: "account." } }] },
  billing: startsWith("payment.", "subscription."),
  invoices: startsWith("invoice."),
})[group];
