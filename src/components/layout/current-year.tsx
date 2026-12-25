"use client";

import { useHydrated } from "@/hooks/use-hydrated";
import { todayInIndia } from "@/lib/dates";

/** Public pages are built ahead of time, so the year they were built with is put right in the browser. */
export const CurrentYear = ({ built }: { built: string }) => (useHydrated() ? todayInIndia().slice(0, 4) : built);
