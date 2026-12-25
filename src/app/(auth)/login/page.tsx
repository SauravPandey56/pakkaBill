import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/auth-forms";
import { googleConfigured } from "@/lib/env";
import { GOOGLE_ERRORS } from "@/modules/auth/google-errors";
import { ADMIN_NEXT, adminBase, currentUser, safeNextPath } from "@/modules/auth/session";

export const metadata: Metadata = { title: "Log in", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const target = safeNextPath(typeof next === "string" ? next : null);
  const user = await currentUser();
  if (user) redirect(target === ADMIN_NEXT ? (user.role === "ADMIN" && adminBase()) || "/dashboard" : target);
  // Only this page, once an admin has logged in, turns the word into the secret address.
  return <LoginForm next={target === ADMIN_NEXT ? `/login?next=${ADMIN_NEXT}` : target} google={googleConfigured()} notice={typeof error === "string" ? GOOGLE_ERRORS[error] : undefined} />;
}
