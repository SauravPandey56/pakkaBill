import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/layout/logo";
import { AppLink } from "@/components/ui/app-link";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

export default function NotFound() {
  return (
    <main id="main" className="flex min-h-dvh flex-col bg-canary text-ink">
      <div className="wrap py-3"><Logo /></div>
      <div className="wrap grid flex-1 content-center items-center gap-12 py-14 md:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
        <div>
          <h1 className="display">Torn out</h1>
          <p className="mt-5 max-w-[44ch] text-lead">This page is not in the book. It may have moved, or it belongs to another account.</p>
          <div className="mt-7 flex flex-wrap gap-2"><Link href="/" className={buttonClass({ size: "lg" })}>Go to the homepage</Link><AppLink href="/dashboard" className={buttonClass({ variant: "quiet", size: "lg" })}>Open your dashboard</AppLink></div>
        </div>
        {/* What is left of the leaf: the stub, and a ragged edge. */}
        <svg viewBox="0 0 320 300" aria-hidden="true" className="w-full max-w-sm justify-self-center max-md:hidden">
          <path d="M34 40h262v160l-20 14-16-12-22 20-18-16-26 24-20-20-24 14-18-22-26 26-20-14-18 18-34-24z" className="fill-pink stroke-ink" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M20 26h262v138l-18 18-20-14-24 24-18-20-26 14-18-22-24 28-22-18-20 12-24-20-22 22-26-14z" className="fill-sheet stroke-ink" strokeWidth="1.5" strokeLinejoin="round" />
          <text x="42" y="68" className="fill-ink" fontSize="25" fontWeight="800" style={{ fontStretch: "80%" }}>Bill No. 404</text>
          <path d="M42 84h218" className="stroke-ink" strokeWidth="2" /><path d="M42 106h120M218 106h42M42 126h92M218 126h42" className="stroke-rule" strokeWidth="6" />
          <path d="M20 26h262" className="stroke-ink" strokeWidth="6" /><path d="M66 26v-8M116 26v-8M186 26v-8M236 26v-8" className="stroke-ink" strokeWidth="4" strokeLinecap="round" />
        </svg>
      </div>
    </main>
  );
}
