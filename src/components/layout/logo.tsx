import Link from "next/link";
import { brand } from "@/config/brand";

/** Wordmark beside three offset copies: triplicate, duplicate, original. */
export function Logo({ href = "/" }: { href?: string }) {
  return (
    // The homepage is the heaviest page, so its scripts wait for a click.
    <Link href={href} prefetch={href === "/" ? false : undefined} aria-label={`${brand.name} home`} className="inline-flex min-h-11 items-center gap-2 text-[1.375rem] font-extrabold leading-none text-current">
      <svg viewBox="0 0 24 24" className="size-7" aria-hidden="true">
        <rect x="9" y="7" width="12" height="15" rx="1.5" className="fill-canary stroke-ink" strokeWidth="1.4" />
        <rect x="6" y="4.5" width="12" height="15" rx="1.5" className="fill-pink stroke-ink" strokeWidth="1.4" />
        <rect x="3" y="2" width="12" height="15" rx="1.5" className="fill-sheet stroke-ink" strokeWidth="1.4" />
        <path d="M6 6.5h6M6 9.5h6M9 12.7h3" className="stroke-ink" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
      <span className="mt-1" style={{ fontStretch: "88%" }}>{brand.name}</span>
    </Link>
  );
}
