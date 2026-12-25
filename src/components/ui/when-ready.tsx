"use client";

import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useHydrated } from "@/hooks/use-hydrated";

/**
 * Pages arrive as finished HTML a moment before their script. Fields that React
 * controls would drop anything typed in that moment, so they wait for it.
 */
export function WhenReady({ children }: { children: ReactNode }) {
  const ready = useHydrated();
  return <fieldset disabled={!ready} aria-busy={!ready || undefined} className="contents">{children}</fieldset>;
}

/** A submit button that waits too: before the script runs, the browser would send the form itself. */
export function SubmitButton({ busy, disabled, ...props }: ComponentProps<typeof Button>) {
  const ready = useHydrated();
  return <Button {...props} type="submit" busy={busy} disabled={disabled || !ready} aria-busy={busy || !ready || undefined} />;
}
