"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { MouseEvent } from "react";
import { AppLink } from "@/components/ui/app-link";
import { buttonClass } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { TOOLS } from "@/config/tools";
import { Logo } from "./logo";

const PAGES = [{ href: "/features", label: "Features" }, { href: "/pricing", label: "Pricing" }, { href: "/faq", label: "FAQ" }];
const NEW_INVOICE = "/dashboard/invoices/new";

/** The menus are native popovers: they open without scripting and close on Escape or an outside click. */
const closeMenu = (event: MouseEvent<HTMLElement>) => event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();

const ToolLinks = () => (
  <ul className="grid gap-x-6 sm:grid-cols-2">
    {TOOLS.map((tool) => (
      <li key={tool.slug}>
        <Link href={`/${tool.slug}`} onClick={closeMenu} className="block rounded-control px-3 py-2.5 hover:bg-leaf">
          <span className="block font-semibold text-ink">{tool.name}</span>
          <span className="block text-sm text-muted">{tool.line}</span>
        </Link>
      </li>
    ))}
  </ul>
);

export function SiteHeader() {
  const path = usePathname();
  const link = "inline-flex min-h-11 items-center rounded-control px-3 pt-0.5 font-semibold text-ink hover:bg-ink/8 aria-[current=page]:underline aria-[current=page]:decoration-2";
  const here = (href: string) => (path === href ? "page" : undefined);
  return (
    <header className="no-print glass sticky top-0 z-(--z-sticky-nav) border-b border-ink text-ink" style={{ "--glass": "var(--color-canary)", "--glass-body": "93%" } as React.CSSProperties}>
      <div className="wrap flex h-16 items-center justify-between gap-4">
        <Logo />
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          <Link href="/features" aria-current={here("/features")} className={link}>Features</Link>
          <button type="button" popoverTarget="tools-menu" className={`${link} gap-1`}>Free tools <Icon name="chevron" className="size-4" /></button>
          <Link href="/pricing" aria-current={here("/pricing")} className={link}>Pricing</Link>
          <Link href="/faq" aria-current={here("/faq")} className={link}>FAQ</Link>
        </nav>
        <div className="hidden items-center gap-2 lg:flex">
          <AppLink href="/login" className={link}>Log in</AppLink>
          <AppLink href={NEW_INVOICE} className={buttonClass()}>New invoice</AppLink>
        </div>
        <button type="button" popoverTarget="site-menu" className="btn btn-plain lg:hidden"><Icon name="menu" /> Menu</button>
      </div>

      <div id="tools-menu" popover="auto" className="popover fixed inset-x-0 top-[4.25rem] m-0 mx-auto w-[min(46rem,calc(100%-2rem))] p-3 text-body"><ToolLinks /></div>
      <nav id="site-menu" popover="auto" aria-label="Menu" className="fixed inset-x-0 top-16 m-0 h-[calc(100dvh-4rem)] max-h-none w-full max-w-none overflow-y-auto bg-paper px-4 py-5 text-body">
        <div className="grid grid-cols-2 gap-2">
          <AppLink href={NEW_INVOICE} className={buttonClass()}>New invoice</AppLink>
          <AppLink href="/login" className={buttonClass({ variant: "quiet" })}>Log in</AppLink>
        </div>
        <ul className="mt-4 border-y border-rule py-2">
          {PAGES.map((page) => <li key={page.href}><Link href={page.href} onClick={closeMenu} className="flex min-h-12 items-center px-3 text-lg font-semibold text-ink">{page.label}</Link></li>)}
        </ul>
        <p className="mt-5 px-3 font-semibold text-ink">Free tools</p>
        <ToolLinks />
      </nav>
    </header>
  );
}
