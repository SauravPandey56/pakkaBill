import type { ReactNode } from "react";

/** The top leaf of the plain reading pages. The other public pages each have an opening of their own. */
export function PageIntro({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="tear bg-canary">
      <div className="wrap pb-14 pt-14 lg:pb-20 lg:pt-20">
        <h1 className="display max-w-[16ch] text-ink" style={{ fontSize: "clamp(2.75rem, 5vw + 0.75rem, 5.25rem)" }}>{title}</h1>
        <p className="mt-5 max-w-[52ch] text-lead text-ink">{children}</p>
      </div>
    </section>
  );
}
