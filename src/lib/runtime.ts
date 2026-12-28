import "server-only";

/**
 * True when executing inside the Cloudflare Workers (`workerd`) runtime.
 * False in Node.js (local dev, tests, and build-time prerendering).
 */
export function isCloudflareWorkers(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
}
