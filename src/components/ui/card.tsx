import type { ReactNode } from "react";
import { Icon } from "./icons";

/** Page title on working screens, with what can be done here beside it. */
export function PageHead({ title, note, children }: { title: ReactNode; note?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0"><h1 className="app-head">{title}</h1>{note && <p className="mt-1.5 max-w-[62ch] text-sm">{note}</p>}</div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

/** One subject on one surface. `i` is its place in the order the cards arrive in. */
export function Card({ title, aside, i = 0, className = "", children }: { title?: ReactNode; aside?: ReactNode; i?: number; className?: string; children: ReactNode }) {
  return (
    <section className={`card arrive p-5 sm:p-6 ${className}`} style={{ "--i": i } as React.CSSProperties}>
      {title && <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2"><h2 className="card-title">{title}</h2>{aside}</div>}
      {children}
    </section>
  );
}

/** How a figure moved against the period before. Better or worse is said by the sign and the arrow, and colour only repeats it. */
export function Change({ percent, more = "good" }: { percent: number | null; more?: "good" | "bad" }) {
  if (percent === null) return <span className="text-sm text-muted">Nothing in the period before</span>;
  const tone = percent === 0 ? "text-muted" : (percent > 0) === (more === "good") ? "text-success" : "text-error";
  return (
    <span className="num text-sm text-muted">
      <span className={`inline-flex items-center gap-1 font-semibold ${tone}`}>{percent !== 0 && <Icon name={percent > 0 ? "up" : "down"} className="size-3.5" />}{percent > 0 && "+"}{percent}%</span> on the period before
    </span>
  );
}
