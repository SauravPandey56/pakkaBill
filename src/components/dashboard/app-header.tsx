"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type MouseEvent, type ReactNode } from "react";
import { adminPages } from "@/components/admin/admin-nav";
import { Logo } from "@/components/layout/logo";
import { Button, buttonClass } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/ui/icons";
import { api } from "@/lib/api-client";
import { clearDraft } from "@/lib/draft";

export interface NavPage {
  href: string; label: string; icon: IconName;
  /** Opens as a new page, so that nothing loaded here, such as analytics, comes along. */
  fresh?: boolean;
}
const PAGES: NavPage[] = [
  { href: "/dashboard", label: "Overview", icon: "chart" },
  { href: "/dashboard/invoices", label: "Invoices", icon: "invoice" },
  { href: "/dashboard/business", label: "Business profile", icon: "shop" },
  { href: "/dashboard/billing", label: "Billing", icon: "card" },
  { href: "/dashboard/settings", label: "Settings", icon: "sliders" },
];

const closeMenu = (event: MouseEvent<HTMLElement>) => event.currentTarget.closest<HTMLElement>("[popover]")?.hidePopover();

/** The month's bills as leaves in a book: torn out when used. */
export function QuotaLeaves({ used, limit }: { used: number; limit: number }) {
  return (
    <span aria-hidden="true" className="flex gap-1">
      {Array.from({ length: limit }, (_, i) => (
        <span key={i} className={`h-5 w-3.5 rounded-[2px] border transition-transform duration-500 ${i < used ? "translate-y-0.5 border-dashed border-edge" : "border-ink bg-canary"}`} />
      ))}
    </span>
  );
}

function NavLinks({ label, pages, current, onNavigate }: { label: string; pages: NavPage[]; current: string; onNavigate?: (event: MouseEvent<HTMLElement>) => void }) {
  return (
    <nav aria-label={label}>
      <ul className="grid gap-0.5">
        {pages.map(({ fresh, ...page }) => {
          const Anchor = fresh ? "a" : Link;
          return (
            <li key={page.href}>
              <Anchor href={page.href} onClick={onNavigate} aria-current={current === page.href ? "page" : undefined}
                className="group flex min-h-10 items-center gap-3 rounded-control px-3 pt-px text-sm font-semibold text-body transition-colors hover:bg-leaf hover:text-ink aria-[current=page]:bg-canary-pale aria-[current=page]:text-ink max-lg:min-h-12 max-lg:text-base">
                <Icon name={page.icon} className="size-5 text-muted group-hover:text-ink group-aria-[current=page]:text-ink" />{page.label}
              </Anchor>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function AccountMenu({ email }: { email: string }) {
  const [leaving, setLeaving] = useState(false);
  async function logout() {
    setLeaving(true);
    try {
      await api("POST", "/api/auth/logout");
      // A full page load, and no saved draft: the next person at this computer finds nothing.
      clearDraft();
      location.replace("/");
    } catch {
      setLeaving(false);
    }
  }
  const row = "flex min-h-11 items-center rounded-control px-3 text-sm font-semibold text-ink hover:bg-leaf";
  return (
    <>
      <p className="px-3 text-sm text-muted">Signed in as</p>
      <p className="break-words px-3 pb-3 text-sm font-semibold text-ink">{email}</p>
      <Link href="/gst-calculator" onClick={closeMenu} className={row}>Free tools</Link>
      <Link href="/contact" onClick={closeMenu} className={row}>Get help</Link>
      <Button variant="quiet" busy={leaving} onClick={() => void logout()} className="mt-3 w-full">Log out</Button>
    </>
  );
}

/** Sidebar on a wide screen, a bar with a menu on a small one. Every signed-in page sits inside it. */
export function AppShell({ name, email, adminHref, quota, children }: { name: string; email: string; adminHref?: string; quota: { used: number; limit: number } | null; children: ReactNode }) {
  const path = usePathname();
  const inAdmin = adminHref !== undefined && path.startsWith(adminHref);
  const own: NavPage[] = adminHref ? [...PAGES, { href: adminHref, label: "Admin", icon: "shield", fresh: true }] : PAGES;
  const pages = inAdmin ? adminPages(adminHref) : own;
  // The longest address that matches, so that a page's children light up their parent.
  const current = pages.filter((page) => path === page.href || path.startsWith(`${page.href}/`)).sort((a, b) => b.href.length - a.href.length)[0]?.href ?? "";
  const left = quota && quota.limit - quota.used;
  const back = <Link href="/dashboard" className="flex min-h-10 items-center gap-3 rounded-control px-3 text-sm font-semibold text-body hover:bg-leaf"><Icon name="chevron" className="size-5 rotate-90 text-muted" />Your invoices</Link>;

  return (
    <div className="min-h-dvh bg-canvas lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <aside className="no-print sticky top-0 hidden h-dvh flex-col gap-5 overflow-y-auto border-r border-rule bg-sheet px-4 pb-4 pt-3 lg:flex">
        <div className="px-2"><Logo href="/dashboard" /></div>
        {!inAdmin && <Link href="/dashboard/invoices/new" className={`${buttonClass()} w-full`}><Icon name="plus" /> New invoice</Link>}
        <NavLinks label={inAdmin ? "Admin" : "Dashboard"} pages={pages} current={current} />
        {inAdmin && back}
        <div className="mt-auto grid gap-3">
          {quota && !inAdmin && (
            <Link href="/dashboard/billing" className="group rounded-control border border-rule p-3 transition-colors hover:border-ink">
              <span className="flex items-center justify-between gap-2"><QuotaLeaves {...quota} /><span className="num text-sm font-semibold text-ink">{left} left</span></span>
              <span className="mt-2 block text-xs text-muted">Free invoices this month. <span className="font-semibold text-ink group-hover:underline">Get unlimited</span></span>
            </Link>
          )}
          <button type="button" popoverTarget="account-menu" className="flex min-h-12 items-center gap-3 rounded-control px-2 text-left hover:bg-leaf">
            <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-control bg-ink pt-0.5 font-bold text-canary">{name.trim().charAt(0).toUpperCase()}</span>
            <span className="min-w-0 flex-1 text-sm"><span className="block truncate font-semibold text-ink">{name}</span></span>
            <span className="sr-only">Account menu</span><Icon name="more" className="size-5 text-muted" />
          </button>
        </div>
      </aside>
      <div id="account-menu" popover="auto" className="popover fixed bottom-20 left-4 right-auto top-auto m-0 w-64 p-3 text-body"><AccountMenu email={email} /></div>

      <header className="no-print glass sticky top-0 z-(--z-sticky-nav) flex h-16 items-center gap-3 border-b border-rule px-4 lg:hidden">
        <Logo href="/dashboard" />
        {quota && (
          <Link href="/dashboard/billing" className="ml-auto flex min-h-11 items-center gap-2 rounded-control px-2 text-sm font-semibold text-ink">
            <QuotaLeaves {...quota} /><span className="num hidden sm:inline">{left} left</span><span className="sr-only sm:hidden">{left} free invoices left this month</span>
          </Link>
        )}
        <button type="button" popoverTarget="app-menu" className={`btn btn-plain btn-sm ${quota ? "" : "ml-auto"}`}><Icon name="menu" /> <span className="max-sm:sr-only">Menu</span></button>
      </header>
      <div id="app-menu" popover="auto" className="fixed inset-x-0 top-16 m-0 h-[calc(100dvh-4rem)] max-h-none w-full max-w-none overflow-y-auto bg-sheet p-4 text-body lg:hidden">
        <Link href="/dashboard/invoices/new" onClick={closeMenu} className={`${buttonClass()} w-full`}><Icon name="plus" /> New invoice</Link>
        <div className="my-4 border-y border-rule py-3"><NavLinks label="Dashboard menu" pages={own} current={current} onNavigate={closeMenu} /></div>
        <AccountMenu email={email} />
      </div>

      <main id="main" className="work min-w-0">{children}</main>
    </div>
  );
}
