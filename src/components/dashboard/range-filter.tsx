"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Strip } from "@/components/ui/strip";
import { formatIsoDate } from "@/lib/dates";
import { RANGE_LABELS, type DateRange } from "@/lib/ranges";

/** One row of dates that scopes everything under it. The old figures stay on screen, dimmed, until the new ones arrive. */
export function RangeFilter({ path, range }: { path: string; range: DateRange }) {
  const router = useRouter();
  const [loading, start] = useTransition();
  const go = (href: string) => start(() => router.push(href, { scroll: false }));
  function choose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    go(`${path}?${new URLSearchParams({ range: "custom", from: String(form.get("from")), to: String(form.get("to")) })}`);
  }
  const chip = "chip min-h-10 whitespace-nowrap aria-[current=true]:border-ink aria-[current=true]:bg-canary";
  return (
    <div data-loading={loading || undefined}>
      <Strip current={range.key} aria-label="Dates" className="-mx-(--gutter) gap-2 px-(--gutter) py-1">
        {Object.entries(RANGE_LABELS).map(([key, label]) => (
          <Link key={key} href={`${path}?range=${key}`} scroll={false} prefetch={false} aria-current={range.key === key ? "true" : undefined} className={chip} onNavigate={(event) => { event.preventDefault(); go(`${path}?range=${key}`); }}>{label}</Link>
        ))}
        <button type="button" popoverTarget="range-dates" aria-current={range.key === "custom" ? "true" : undefined} className={chip}>Choose dates</button>
      </Strip>
      <form id="range-dates" popover="auto" action={path} onSubmit={choose} className="popover fixed inset-x-4 top-24 m-0 mx-auto w-[min(24rem,calc(100%-2rem))] p-5 text-body">
        <input type="hidden" name="range" value="custom" />
        <p className="card-title mb-4">Choose dates</p>
        <div className="grid grid-cols-2 gap-3">
          <TextField label="From" name="from" type="date" required defaultValue={range.from} />
          <TextField label="To" name="to" type="date" required defaultValue={range.to} />
        </div>
        <Button type="submit" busy={loading} className="mt-4 w-full">Show these dates</Button>
      </form>
      <p className="num mt-2 text-sm text-muted" role="status">{loading ? "Loading" : `${formatIsoDate(range.from)} to ${formatIsoDate(range.to)}, compared with ${formatIsoDate(range.previous.from)} to ${formatIsoDate(range.previous.to)}`}</p>
    </div>
  );
}
