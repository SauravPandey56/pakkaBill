"use client";

import { useLayoutEffect, useRef } from "react";
import { useHydrated } from "@/hooks/use-hydrated";
import { formatINR } from "@/lib/money";

/**
 * A figure that counts to its new value when it changes, or when the page is
 * opened from inside the app. On a full page load the figure is already on
 * screen, so it stays put.
 */
export function CountUp({ value, text, money = false }: { value: number; text: string; money?: boolean }) {
  const node = useRef<HTMLSpanElement>(null);
  const from = useRef(useHydrated() ? 0 : value);
  useLayoutEffect(() => {
    const [span, start] = [node.current!, from.current];
    from.current = value;
    if (start === value || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const show = (amount: number) => { span.textContent = money ? formatINR(BigInt(Math.round(amount))) : String(Math.round(amount)); };
    const began = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const part = Math.min(1, Math.max(0, now - began) / 600);
      if (part === 1) { span.textContent = text; return; }
      show(start + (value - start) * (1 - (1 - part) ** 3));
      frame = requestAnimationFrame(step);
    };
    show(start);
    frame = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(frame); span.textContent = text; };
  }, [value, text, money]);
  return <span ref={node} className="tabular-nums">{text}</span>;
}
