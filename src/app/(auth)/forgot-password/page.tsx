import type { Metadata } from "next";
import { connection } from "next/server";
import { ForgotForm } from "@/components/auth/auth-forms";

export const metadata: Metadata = { title: "Forgot password", robots: { index: false } };

export default async function ForgotPage() {
  await connection(); // Rendered per request so the page can carry a CSP nonce.
  return <ForgotForm />;
}
