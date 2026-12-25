"use client";

import { Plot, type ChartProps } from "./plot";
import { TONES } from "./tones";

/** Lines over time. The first series is the story and gets a wash under it. */
export function TrendChart(props: ChartProps) {
  const { points, series } = props;
  const x = (i: number) => ((i + 0.5) / points.length) * 100;
  return (
    <Plot {...props}>
      {({ top, active }) => {
        const y = (value: number) => 100 - (value / top) * 100;
        const at = active ?? points.length - 1;
        return (
          <div className="pointer-events-none absolute inset-0">
            {active !== null && <span className="absolute inset-y-0 border-l border-edge" style={{ left: `${x(active)}%` }} />}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="chart-line absolute inset-0 size-full overflow-visible">
              {series.map((row, s) => {
                const line = row.values.map((value, i) => `${i ? "L" : "M"}${x(i).toFixed(2)} ${y(value).toFixed(2)}`).join("");
                return (
                  <g key={row.name}>
                    {s === 0 && <path d={`${line}L${x(points.length - 1).toFixed(2)} 100L${x(0).toFixed(2)} 100Z`} fill={TONES[row.tone]} opacity="0.1" />}
                    <path d={line} fill="none" stroke={TONES[row.tone]} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                  </g>
                );
              })}
            </svg>
            {series.map((row) => <span key={row.name} aria-hidden="true" className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-sheet" style={{ left: `${x(at)}%`, top: `${y(row.values[at]!)}%`, background: TONES[row.tone] }} />)}
          </div>
        );
      }}
    </Plot>
  );
}

/** Columns over time. Several series stand on one another. */
export function ColumnChart(props: ChartProps) {
  const { points, series } = props;
  return (
    <Plot {...props} stacked>
      {({ top, active }) => (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}>
          {points.map((point, i) => (
            <span key={point.long} className={`chart-bar flex h-full flex-col-reverse items-center gap-0.5 px-px ${active === null || active === i ? "" : "opacity-45"}`} style={{ animationDelay: `${Math.min(i * 25, 300)}ms` }}>
              {series.map((row) => row.values[i]! > 0 && <span key={row.name} className="w-full max-w-6 rounded-t-[4px]" style={{ height: `${(row.values[i]! / top) * 100}%`, background: TONES[row.tone] }} />)}
            </span>
          ))}
        </div>
      )}
    </Plot>
  );
}
