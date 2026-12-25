import Link from "next/link";
import { brand } from "@/config/brand";
import { TOOLS } from "@/config/tools";

const PAGES = [["/features", "Features"], ["/pricing", "Pricing"], ["/faq", "FAQ"], ["/about", "About"], ["/contact", "Contact"]] as const;
const LEGAL = [["/privacy", "Privacy policy"], ["/terms", "Terms and conditions"], ["/refunds", "Refund policy"]] as const;
const link = "inline-flex min-h-9 items-center text-on-ink hover:underline";

export function SiteFooter() {
  return (
    <footer className="on-ink no-print bg-ink text-on-ink">
      <div className="wrap grid gap-x-8 gap-y-10 pb-10 pt-20 sm:grid-cols-2 lg:grid-cols-[1.4fr_2fr_1fr_1fr]">
        <div>
          <p className="section-head text-paper">{brand.name}</p>
          <p className="mt-3 max-w-[28ch]">{brand.tagline}.</p>
        </div>
        <nav aria-label="Free tools">
          <h2 className="mb-2 font-semibold text-paper">Free tools</h2>
          <ul className="gap-x-8 lg:columns-2">{TOOLS.map((tool) => <li key={tool.slug}><Link className={link} href={`/${tool.slug}`}>{tool.name}</Link></li>)}</ul>
        </nav>
        <nav aria-label="Pages">
          <h2 className="mb-2 font-semibold text-paper">{brand.name}</h2>
          <ul>{PAGES.map(([href, label]) => <li key={href}><Link className={link} href={href}>{label}</Link></li>)}</ul>
        </nav>
        <nav aria-label="Legal">
          <h2 className="mb-2 font-semibold text-paper">Legal</h2>
          <ul>{LEGAL.map(([href, label]) => <li key={href}><Link className={link} href={href}>{label}</Link></li>)}</ul>
        </nav>
      </div>
      <p className="wrap border-t border-ink-2 py-6 text-sm text-on-ink-muted">{brand.name} makes documents. It does not file GST returns and is not connected to the GST portal.</p>
    </footer>
  );
}
