import Link from "next/link";
import { ContactForm } from "@/components/marketing/contact-form";
import { brand } from "@/config/brand";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({ title: "Contact", description: `Write to ${brand.name} about your account, a payment or a problem.`, path: "/contact" });

export default function ContactPage() {
  return (
    <>
      <section className="bg-pink-pale">
        <div className="wrap grid gap-10 py-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16 lg:py-20">
          <div>
            <h1 className="display text-ink" style={{ fontSize: "clamp(2.75rem, 5vw + 0.75rem, 5.25rem)" }}>Write to us</h1>
            <p className="mt-4 max-w-[38ch] text-lead">About your account, a payment, or something that looks wrong.</p>
            <h2 className="mb-3 mt-10 font-semibold text-ink">Quicker than writing</h2>
            <dl className="border-t border-ink">
              <div className="border-b border-ink/20 py-3.5"><dt className="font-semibold text-ink">A question about plans, GST or PDFs</dt><dd>It is probably on the <Link href="/faq" className="prose-link">questions page</Link>.</dd></div>
              <div className="border-b border-ink/20 py-3.5"><dt className="font-semibold text-ink">Stopping Premium</dt><dd>Cancel it yourself under Billing in your dashboard.</dd></div>
              <div className="border-b border-ink/20 py-3.5"><dt className="font-semibold text-ink">A payment that has not shown up</dt><dd>Use &ldquo;Check payment status&rdquo; under Billing first.</dd></div>
            </dl>
          </div>
          <div className="card self-start p-6 sm:p-9"><ContactForm /></div>
        </div>
      </section>
    </>
  );
}
