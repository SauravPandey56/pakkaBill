"use client";

import { useId, useState } from "react";

/** A small "?" that explains a term. Opens on hover, focus or tap, and closes on Escape. */
export function Tip({ about, children }: { about: string; children: string }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button type="button" aria-label={`About ${about}`} aria-describedby={open ? id : undefined} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onClick={() => setOpen(true)} onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }}
        className="grid size-6 place-items-center rounded-full text-xs font-bold text-muted hover:bg-leaf hover:text-ink">?</button>
      {open && <span role="tooltip" id={id} className="arrive absolute bottom-full left-1/2 z-20 mb-1 w-60 -translate-x-1/2 rounded-control bg-ink px-3 py-2 text-left text-sm font-normal text-on-ink shadow-float">{children}</span>}
    </span>
  );
}
