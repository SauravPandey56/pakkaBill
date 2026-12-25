import type { ReactNode } from "react";
import { PageIntro } from "./page-intro";

export function LegalPage({ title, updated, short, aside, children }: { title: string; updated: string; /** The points most people come for. */ short: string[]; aside?: ReactNode; children: ReactNode }) {
  return (
    <article>
      <PageIntro title={title}>Last updated {updated}</PageIntro>
      <div className="wrap grid items-start gap-12 py-14 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-20 lg:py-20">
        <aside aria-label="In short" className="card p-6 lg:sticky lg:top-24 lg:order-last">
          <p className="title text-ink">In short</p>
          <ul className="mt-4 grid gap-3 border-t border-rule pt-4">{short.map((point) => <li key={point}>{point}</li>)}</ul>
          {aside}
        </aside>
        <div className="prose">{children}</div>
      </div>
    </article>
  );
}
