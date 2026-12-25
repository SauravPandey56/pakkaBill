"use client";

import { useEffect, useRef, type ComponentProps } from "react";

/** A row of tabs or dates that scrolls on a small screen. The chosen one is always brought into view. */
export function Strip({ current, className = "", ...props }: ComponentProps<"nav"> & { current: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = ref.current!;
    const chosen = nav.querySelector("[aria-current]");
    if (!chosen) return;
    const [outer, inner] = [nav.getBoundingClientRect(), chosen.getBoundingClientRect()];
    nav.scrollLeft += inner.left - outer.left - (outer.width - inner.width) / 2;
  }, [current]);
  return <nav ref={ref} className={`flex overflow-x-auto ${className}`} {...props} />;
}
