import type { Metadata } from "next";
import { AdminLoginForm } from "@/components/auth/auth-forms";
import { requireAdminLogin, type AdminParams } from "@/modules/auth/session";

export const metadata: Metadata = { title: "Admin login", robots: { index: false, follow: false } };

export default async function AdminLoginPage({ params }: { params: AdminParams }) {
  await requireAdminLogin(params);
  return <AdminLoginForm />;
}
