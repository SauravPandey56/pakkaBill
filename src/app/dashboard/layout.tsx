import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/dashboard/app-header";
import { getDb } from "@/lib/db";
import { accountLabel } from "@/modules/auth/admin-username";
import { adminBase, currentUser } from "@/modules/auth/session";
import { getUsage } from "@/modules/invoice/quota";
import { getEntitlements } from "@/modules/subscription/entitlements";

export const metadata: Metadata = { title: "Dashboard", robots: { index: false, follow: false } };

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  // Every page below checks access for itself and redirects with its own address, so that people
  // land where they were going. A redirect from here would win the race and lose that address.
  const user = await currentUser();
  if (!user) return children;
  const db = await getDb();
  const [{ monthlyInvoiceLimit: limit }, used] = await Promise.all([getEntitlements(db, user.id), getUsage(db, user.id)]);
  return <AppShell name={user.name} email={accountLabel(user)} adminHref={user.role === "ADMIN" ? adminBase() : undefined} quota={limit === null ? null : { used: Math.min(used, limit), limit }}>{children}</AppShell>;
}
