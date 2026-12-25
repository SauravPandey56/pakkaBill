"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};

/** False while the server's HTML is on screen, true once the browser has taken over. */
export const useHydrated = () => useSyncExternalStore(never, () => true, () => false);
