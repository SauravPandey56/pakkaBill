"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavPage } from "@/components/dashboard/app-header";
import { Strip } from "@/components/ui/strip";

/** The admin pages under the secret address, which only an admin's own pages ever contain. */
export const adminPages = (base: string): NavPage[] => [
  { href: base, label: "Summary", icon: "chart" },
  { href: `${base}/users`, label: "Users", icon: "users" },
  { href: `${base}/subscriptions`, label: "Subscriptions", icon: "loop" },
  { href: `${base}/payments`, label: "Payments", icon: "card" },
  { href: `${base}/audit`, label: "Audit log", icon: "clock" },
];

/** Tabs for small screens. On a wide one the sidebar lists the same pages. */
export function AdminNav({ base }: { base: string }) {
  const path = usePathname();
  return (
    <Strip current={path} aria-label="Admin" className="-mx-(--gutter) mb-7 gap-1 border-b border-rule px-(--gutter) lg:hidden">
      {adminPages(base).map((page) => <Link key={page.href} href={page.href} aria-current={path === page.href ? "page" : undefined} className="inline-flex min-h-11 items-center whitespace-nowrap border-b-[3px] border-transparent px-3 pt-1 text-sm font-semibold text-ink hover:border-rule aria-[current=page]:border-ink">{page.label}</Link>)}
    </Strip>
  );
}
