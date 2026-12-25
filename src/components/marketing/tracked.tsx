"use client";

import { useEffect, useRef, type ComponentProps } from "react";
import { AppLink } from "@/components/ui/app-link";
import { track, type AnalyticsEvents } from "@/modules/analytics/events";

export function UpgradeLink({ location, onClick, ...rest }: ComponentProps<"a"> & { location: AnalyticsEvents["upgrade_clicked"]["location"] }) {
  return <AppLink {...rest} onClick={(event) => { track("upgrade_clicked", { location }); onClick?.(event); }} />;
}

/** Reports a pricing view once, when the prices are actually on screen. */
export function PricingViewed() {
  const mark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      track("pricing_viewed");
      observer.disconnect();
    });
    if (mark.current) observer.observe(mark.current);
    return () => observer.disconnect();
  }, []);
  return <span ref={mark} aria-hidden="true" />;
}
