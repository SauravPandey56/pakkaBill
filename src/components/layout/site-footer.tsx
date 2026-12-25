import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icons";
import { brand } from "@/config/brand";
import { TOOLS } from "@/config/tools";
import { todayInIndia } from "@/lib/dates";
import { CurrentYear } from "./current-year";

const PRODUCT = [["/features", "Features"], ["/pricing", "Pricing"], ["/faq", "FAQ"], ["/about", "About"], ["/contact", "Contact"]] as const;
const LEGAL = [["/privacy", "Privacy policy"], ["/terms", "Terms and conditions"], ["/refunds", "Refund policy"]] as const;
const CONNECT = [
  { icon: "linkedin", label: "LinkedIn", href: brand.links.linkedin },
  { icon: "github", label: "GitHub", href: brand.links.github },
  { icon: "code", label: `View ${brand.name} on GitHub`, href: brand.links.repository },
] as const;

// Tall enough for a thumb on touch screens, closer together beside a mouse.
const link = "inline-flex min-h-11 items-center text-on-ink decoration-on-ink-muted transition-colors hover:text-paper hover:underline lg:min-h-9";
const heading = "mb-2 font-semibold text-paper";

function LinkGroup({ title, links, className = "" }: { title: string; links: readonly (readonly [href: string, label: string])[]; className?: string }) {
  return (
    <nav aria-label={title} className={className}>
      <h2 className={heading}>{title}</h2>
      <ul>{links.map(([href, label]) => <li key={href}><Link className={link} href={href}>{label}</Link></li>)}</ul>
    </nav>
  );
}

const Mark = ({ name, children }: { name: "mail" | (typeof CONNECT)[number]["icon"]; children: ReactNode }) => (
  <><Icon name={name} className="mr-2.5 size-5 text-on-ink-muted transition-colors group-hover:text-paper" />{children}</>
);

export function SiteFooter() {
  return (
    <footer className="on-ink no-print bg-ink text-on-ink">
      <div className="wrap grid grid-cols-2 gap-x-6 gap-y-10 pb-12 pt-20 sm:grid-cols-[auto_auto_auto] lg:grid-cols-[minmax(0,1fr)_auto_auto_auto_auto] xl:gap-x-14">
        <div className="col-span-full lg:col-span-1">
          <p className="section-head"><Link href="/" aria-label={`${brand.name} home`} className="inline-flex min-h-11 items-center text-paper transition-colors hover:text-canary">{brand.name}</Link></p>
          <p className="mt-3 font-semibold text-paper">{brand.tagline}.</p>
          <p className="mt-2 max-w-[38ch] text-on-ink-muted">{brand.summary}</p>
        </div>
        <LinkGroup title="Free tools" links={TOOLS.map((tool) => [`/${tool.slug}`, tool.name])} className="col-span-full sm:col-span-1" />
        <LinkGroup title="Product" links={PRODUCT} />
        <LinkGroup title="Legal" links={LEGAL} />
        <section aria-labelledby="footer-connect" className="col-span-full border-t border-ink-2 pt-8 lg:col-span-1 lg:border-0 lg:pt-0">
          <h2 id="footer-connect" className={heading}>Connect</h2>
          <ul className="sm:grid sm:grid-cols-2 lg:block">
            <li><a className={`${link} group`} href={`mailto:${brand.links.email}`}><Mark name="mail"><span className="sr-only">Email </span>{brand.links.email}</Mark></a></li>
            {CONNECT.map(({ icon, label, href }) => (
              <li key={href}>
                <a className={`${link} group`} href={href} target="_blank" rel="noopener noreferrer">
                  <Mark name={icon}>{label}<span className="sr-only"> (opens in a new tab)</span></Mark>
                  <Icon name="external" className="ml-1.5 size-4 text-on-ink-muted transition-colors group-hover:text-paper" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <div className="wrap">
        <div className="flex flex-col gap-x-10 gap-y-2 border-t border-ink-2 py-6 text-sm text-on-ink-muted lg:flex-row lg:justify-between">
          <p>© <CurrentYear built={todayInIndia().slice(0, 4)} /> {brand.name}. All rights reserved.</p>
          <p>{brand.name} makes documents. It does not file GST returns and is not connected to the GST portal.</p>
        </div>
      </div>
    </footer>
  );
}
