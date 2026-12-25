"use client";

import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { chartTop, shortRupees } from "@/lib/money";
import { TONES } from "./tones";

export interface Point { short: string; long: string }
/** Values place the marks. Labels are the exact figures, written by the server. */
export interface Series { name: string; tone: keyof typeof TONES; values: number[]; labels: string[] }
export interface ChartProps { title: string; points: Point[]; series: Series[]; unit: "rupees" | "count"; empty: string; className?: string }

/** The top of the axis. Counts stop at an even number, so the middle line is a whole one. */
function topOf(max: number, unit: ChartProps["unit"]) {
  if (unit === "rupees") return chartTop(max);
  const top = max > 0 ? chartTop(max) : 4;
  return top % 2 ? top + 1 : top;
}

export const Legend = ({ series }: { series: Pick<Series, "name" | "tone">[] }) => (
  <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-body">
    {series.map((row) => <li key={row.name} className="flex items-center gap-2"><span aria-hidden="true" className="h-2.5 w-2.5 rounded-[3px]" style={{ background: TONES[row.tone] }} />{row.name}</li>)}
  </ul>
);

/**
 * Axis, grid, pointer and keyboard for every chart. One tab stop: the arrow
 * keys move along it, and a screen reader hears each point as it is reached.
 */
export function Plot({ title, points, series, unit, empty, className = "h-56", stacked = false, children }: ChartProps & { stacked?: boolean; children: (plot: { top: number; active: number | null }) => ReactNode }) {
  const [active, setActive] = useState<number | null>(null);
  const count = points.length;
  const last = count - 1;
  const peaks = points.map((_, i) => (stacked ? series.reduce((sum, row) => sum + row.values[i]!, 0) : Math.max(...series.map((row) => row.values[i]!))));
  const top = topOf(Math.max(...peaks), unit);
  const nothing = Math.max(...peaks) === 0;
  const tick = (value: number) => (unit === "rupees" ? shortRupees(value) : String(value));
  const every = count > 14 ? Math.ceil(count / 6) : 1;

  function move(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    setActive(Math.min(last, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * count))));
  }
  function onKeyDown(event: KeyboardEvent) {
    const at = active ?? last;
    const next = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: last }[event.key];
    if (event.key === "Escape") setActive(null);
    if (next === undefined) return;
    event.preventDefault();
    setActive(Math.min(last, Math.max(0, next)));
  }
  const read = active ?? last;

  return (
    <div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
        <div aria-hidden="true" className={`num flex flex-col justify-between text-right text-xs text-muted ${className}`}>
          {[top, top / 2, 0].map((value) => <span key={value} className="-my-2.5">{tick(value)}</span>)}
        </div>
        <div
          role="slider" tabIndex={0} aria-label={title} aria-orientation="horizontal" aria-valuemin={1} aria-valuemax={count} aria-valuenow={read + 1}
          aria-valuetext={`${points[read]!.long}: ${series.map((row) => `${row.name} ${row.labels[read]}`).join(", ")}`}
          onPointerMove={move} onPointerDown={move} onPointerLeave={() => setActive(null)} onFocus={(event) => { if (event.currentTarget.matches(":focus-visible")) setActive(last); }} onBlur={() => setActive(null)} onKeyDown={onKeyDown}
          className={`relative touch-pan-y rounded-[4px] ${className}`}
        >
          <div aria-hidden="true" className="absolute inset-0 flex flex-col justify-between"><span className="border-t border-rule" /><span className="border-t border-rule" /><span className="border-t border-edge" /></div>
          {nothing ? <p className="absolute inset-0 grid place-items-center text-sm text-muted"><span className="bg-sheet px-3">{empty}</span></p> : children({ top, active })}
          {active !== null && !nothing && (
            <div aria-hidden="true" className="num pointer-events-none absolute top-0 z-10 min-w-36 rounded-control bg-ink px-3 py-2 text-sm text-on-ink shadow-float"
              style={{ left: `${((active + 0.5) / count) * 100}%`, transform: active > last / 2 ? "translateX(calc(-100% - 12px))" : "translateX(12px)" }}>
              <p className="whitespace-nowrap text-xs text-on-ink-muted">{points[active]!.long}</p>
              {series.map((row) => (
                <p key={row.name} className="mt-0.5 flex items-center gap-2 whitespace-nowrap"><span className="h-[3px] w-3 rounded-full ring-1 ring-paper/60" style={{ background: TONES[row.tone] }} /><strong className="text-paper">{row.labels[active]}</strong> {row.name.toLowerCase()}</p>
              ))}
            </div>
          )}
        </div>
        <span />
        <div aria-hidden="true" className="mt-2 grid text-xs text-muted" style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}>
          {points.map((point, i) => (
            <span key={point.long} className={`flex justify-center whitespace-nowrap ${(last - i) % every ? "invisible" : count > 7 && (last - i) % (every * 2) ? "max-sm:invisible" : ""}`}><span>{point.short}</span></span>
          ))}
        </div>
      </div>
      <details className="mt-3 text-sm">
        <summary className="inline-flex min-h-9 items-center font-semibold text-ink underline decoration-rule hover:decoration-ink">Show as a table</summary>
        <div className="mt-1 max-h-72 overflow-y-auto" tabIndex={0} role="region" aria-label={`${title}, as a table`}>
          <table className="table num max-sm:[&_:is(th,td)]:px-1!">
            <thead><tr><th scope="col">{points[0]!.long.split(" ").length === 3 ? "Day" : "Month"}</th>{series.map((row) => <th key={row.name} scope="col" className="text-right!">{row.name}</th>)}</tr></thead>
            <tbody>{points.map((point, i) => <tr key={point.long}><td>{point.long}</td>{series.map((row) => <td key={row.name} className="text-right">{row.labels[i]}</td>)}</tr>)}</tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
