import Link from "next/link";
import type { ReactNode } from "react";
import { TONES } from "./tones";

export interface Part { name: string; value: bigint | number; label: string; note?: ReactNode; tone: keyof typeof TONES | "quiet"; href?: string }

const colour = (tone: Part["tone"]) => (tone === "quiet" ? "var(--color-edge)" : TONES[tone]);

/** One whole split into parts, drawn to scale, with every part named and counted underneath. */
export function SplitBar({ label, parts }: { label: string; parts: Part[] }) {
  const total = parts.reduce((sum, part) => sum + Number(part.value), 0);
  return (
    <div>
      <div role="img" aria-label={`${label}: ${parts.map((part) => `${part.name} ${part.label}`).join(", ")}`} className="chart-share flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-leaf">
        {total > 0 && parts.map((part) => Number(part.value) > 0 && <span key={part.name} className="h-full min-w-1" style={{ flex: `${Number(part.value) / total} 1 0`, background: colour(part.tone) }} />)}
      </div>
      <dl className="mt-4 grid gap-1">
        {parts.map((part) => (
          <div key={part.name} className="flex items-baseline justify-between gap-3 py-1">
            <dt className="flex min-w-0 items-baseline gap-2.5 text-sm"><span aria-hidden="true" className="size-2.5 shrink-0 rounded-[3px]" style={{ background: colour(part.tone) }} />
              <span className="min-w-0">{part.href ? <Link href={part.href} className="font-semibold text-ink underline decoration-rule hover:decoration-ink">{part.name}</Link> : <span className="font-semibold text-ink">{part.name}</span>}{part.note !== undefined && <span className="text-muted"> {part.note}</span>}</span>
            </dt>
            <dd className="num whitespace-nowrap font-semibold text-ink">{part.label}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Names in order of size, each with a thin bar measured against the largest. */
export function RankList({ rows }: { rows: { name: string; value: bigint; label: string; note: ReactNode }[] }) {
  const top = Number(rows[0]?.value ?? 1);
  return (
    <ol className="grid gap-4">
      {rows.map((row) => (
        <li key={row.name}>
          <div className="flex items-baseline justify-between gap-3"><span className="min-w-0 wrap-anywhere font-semibold text-ink">{row.name}</span><span className="num whitespace-nowrap font-semibold text-ink">{row.label}</span></div>
          <span aria-hidden="true" className="chart-share mt-1.5 block h-1.5 rounded-full bg-carbon" style={{ width: `${Math.max(1, (Number(row.value) / top) * 100)}%` }} />
          <p className="num mt-1 text-sm text-muted">{row.note}</p>
        </li>
      ))}
    </ol>
  );
}
