import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminNav } from "@/components/admin/admin-nav";
import { AppShell } from "@/components/dashboard/app-header";
import { adminBase, requirePageAdmin, type AdminParams } from "@/modules/auth/session";

export const metadata: Metadata = { title: { default: "Admin", template: "%s | Admin" }, robots: { index: false, follow: false } };

export default async function AdminLayout({ children, params }: { children: ReactNode; params: AdminParams }) {
  const user = await requirePageAdmin(params);
  const base = adminBase()!;
  return <AppShell name={user.name} email={user.email} adminHref={base} quota={null}><AdminNav base={base} />{children}</AppShell>;
}
