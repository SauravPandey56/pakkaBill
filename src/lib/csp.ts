/** Razorpay Checkout and GA4 are the only third parties a page may talk to. */
const ANALYTICS = "https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com";

/**
 * Pages behind a sign-in get a nonce and strict-dynamic. Public pages are
 * prerendered, so they cannot carry a per-request nonce; they hold no user data.
 */
export function contentSecurityPolicy({ nonce, https, dev }: { nonce?: string; https: boolean; dev: boolean }): string {
  const scripts = nonce ? `'nonce-${nonce}' 'strict-dynamic'` : "'unsafe-inline' https://*.googletagmanager.com";
  return [
    "default-src 'self'",
    `script-src 'self' ${scripts}${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https://cdn.razorpay.com ${ANALYTICS}`,
    "font-src 'self'",
    `connect-src 'self' https://api.razorpay.com https://lumberjack.razorpay.com ${ANALYTICS}${dev ? " ws:" : ""}`,
    // blob: is the PDF a tool has just made, printed from a hidden frame. Such a frame keeps this policy.
    "frame-src 'self' blob: https://api.razorpay.com https://checkout.razorpay.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}
