import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";

// Node 25 defines its own localStorage, which hides the one jsdom provides.
const { jsdom } = globalThis as { jsdom?: { window: Window } };
if (jsdom) Object.defineProperty(globalThis, "localStorage", { value: jsdom.window.localStorage, configurable: true });

afterEach(async () => {
  if (typeof document !== "undefined") (await import("@testing-library/react")).cleanup();
});
