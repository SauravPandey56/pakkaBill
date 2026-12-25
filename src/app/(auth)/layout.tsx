import type { ReactNode } from "react";
import { Logo } from "@/components/layout/logo";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canary text-ink">
      <header className="wrap py-3"><Logo /></header>
      <main id="main" className="wrap flex flex-1 items-start justify-center pb-16 pt-4 text-body sm:items-center sm:pt-8">{children}</main>
    </div>
  );
}
