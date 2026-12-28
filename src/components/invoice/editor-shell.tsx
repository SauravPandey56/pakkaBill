"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Notice } from "@/components/ui/feedback";
import { Segmented } from "@/components/ui/field";

export type EditorMessage = { tone: "error" | "success"; text: string } | null;
export const details = (count: number) => (count === 1 ? "1 detail" : `${count} details`);

/** What the bar at the foot holds: the total, how far along the work is, and the ways out. */
export function Dock({ label, total, unfinished, done, check, message, children }: {
  label: string; total: string; unfinished: number;
  /** Said once nothing is missing. */
  done: string;
  /** Marks the missing fields and goes to the first of them. */
  check: () => unknown; message: EditorMessage; children: ReactNode;
}) {
  return (
    <>
      <div aria-live="polite" className="mb-3 empty:hidden">{message && <Notice tone={message.tone}>{message.text}</Notice>}</div>
      <div className="flex items-center gap-2">
        <div className="mr-auto min-w-0">
          <p className="num truncate font-bold text-ink"><span className="font-normal max-sm:sr-only">{label} </span>{total}</p>
          {unfinished > 0
            ? <button type="button" onClick={() => { check(); }} className="block min-h-6 text-left text-sm text-body underline decoration-edge underline-offset-4 hover:decoration-current">{details(unfinished)} to fill in</button>
            : <p className="min-h-6 text-sm font-semibold text-success">{done}</p>}
        </div>
        {children}
      </div>
    </>
  );
}

/** Form on the left, the page on the right. On small screens the two take turns. */
export function EditorShell({ form, preview, above, actions }: { form: ReactNode; preview: ReactNode; /** Choices about the page, over the page. */ above?: ReactNode; actions: ReactNode }) {
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const shell = useRef<HTMLDivElement>(null);
  const place = useRef<number | null>(null);

  function change(next: typeof tab) {
    if (next === "preview") place.current = scrollY;
    setTab(next);
  }
  // The switch stays in reach on a long form. The page opens at its top, and going back returns to the same field.
  useLayoutEffect(() => {
    if (place.current === null) return;
    if (tab === "edit") scrollTo({ top: place.current, behavior: "instant" });
    else if (shell.current!.getBoundingClientRect().top < 0) shell.current!.scrollIntoView({ behavior: "instant" });
  }, [tab]);

  return (
    <div ref={shell}>
      <div className="no-print glass sticky top-(--bar) z-100 -mx-(--gutter) mb-4 px-(--gutter) py-2 lg:hidden">
        <Segmented hideLegend legend="View" name="editor-view" value={tab} options={[{ value: "edit", label: "Edit" }, { value: "preview", label: "Preview" }]} onChange={change} />
      </div>
      <div className="grid items-start gap-10 lg:grid-cols-2 xl:gap-12">
        <div className={`no-print min-w-0 ${tab === "edit" ? "" : "max-lg:hidden"}`}>{form}</div>
        <div className={`min-w-0 lg:sticky lg:top-[calc(var(--bar)+1.25rem)] ${tab === "preview" ? "" : "max-lg:hidden"}`}>
          {above && <div className="mx-auto mb-3 flex max-w-[40rem] flex-wrap items-center justify-between gap-3">{above}</div>}
          <div role="region" aria-label="Preview" tabIndex={0} className={`mx-auto max-w-[40rem] lg:overflow-y-auto lg:p-1 ${above ? "lg:max-h-[calc(100svh-var(--bar)-11rem)]" : "lg:max-h-[calc(100svh-var(--bar)-7.5rem)]"}`}>{preview}</div>
        </div>
      </div>
      {/* The hard shadow covers a gap Chromium can paint under the bar when a message makes it taller. */}
      <div className="no-print glass max-sm:[&_.btn]:px-3 sticky bottom-0 z-100 -mx-(--gutter) mt-8 border-t border-ink px-(--gutter) py-3 shadow-[0_4px_0_var(--color-sheet)]">{actions}</div>
    </div>
  );
}

/** Asks before the tab closes with typed work in it. */
export function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);
}

/** Opens the browser's print dialog on the PDF itself, so paper matches the download. */
export function printPdf(path: string) {
  document.getElementById("print-frame")?.remove();
  const frame = Object.assign(document.createElement("iframe"), { id: "print-frame", src: path, title: "Print" });
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;visibility:hidden";
  frame.onload = () => {
    try {
      frame.contentWindow!.focus();
      frame.contentWindow!.print();
    } catch {
      open(path, "_blank", "noopener"); // The browser would not let the frame print.
    }
  };
  document.body.appendChild(frame);
}
