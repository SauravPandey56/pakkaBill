import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/auth-forms";
import { googleConfigured } from "@/lib/env";
import { GOOGLE_ERRORS } from "@/modules/auth/google-errors";
import { currentUser, safeNextPath } from "@/modules/auth/session";

export const metadata: Metadata = { title: "Log in", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const target = safeNextPath(typeof next === "string" ? next : null);
  if (await currentUser()) redirect(target);
  return <LoginForm next={target} google={googleConfigured()} notice={typeof error === "string" ? GOOGLE_ERRORS[error] : undefined} />;
}
