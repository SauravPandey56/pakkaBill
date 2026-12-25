"use client";

import { useSyncExternalStore } from "react";

/** False on the server and during hydration, then follows the media query. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      const media = matchMedia(query);
      media.addEventListener("change", listener);
      return () => media.removeEventListener("change", listener);
    },
    () => matchMedia(query).matches,
    () => false,
  );
}

/** Screens with room for the 3D scenes, for visitors who have not asked for less motion. */
export const useRichMotion = () => useMedia("(min-width: 64rem) and (prefers-reduced-motion: no-preference)");
