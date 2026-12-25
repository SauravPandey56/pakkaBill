"use client";

import Link from "next/link";
import { Button, buttonClass } from "./button";

/** Shown by every error.tsx. The reference matches the server log; the cause itself is never displayed. */
export function ErrorView({ error, reset, home }: { error: Error & { digest?: string }; reset: () => void; home: { href: string; label: string } }) {
  return (
    <div role="alert" className="wrap py-24">
      <h1 className="section-head">This page did not load</h1>
      <p className="mt-4 max-w-[50ch]">Something went wrong on our side. Your saved work is safe. Try again, and if it keeps happening, write to us{error.digest && <> with reference <code className="num">{error.digest}</code></>}.</p>
      <div className="mt-6 flex flex-wrap gap-2"><Button onClick={reset}>Try again</Button><Link href={home.href} className={buttonClass({ variant: "quiet" })}>{home.label}</Link></div>
    </div>
  );
}
