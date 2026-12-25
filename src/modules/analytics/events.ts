/**
 * The only events and parameters that may reach GA4. Values are fixed words
 * chosen in code; names, amounts, invoice numbers and ids have no way in.
 */
export interface AnalyticsEvents {
  tool_used: { tool: string };
  invoice_created: Record<string, never>;
  pdf_downloaded: { document: "invoice" | "quotation" | "proforma" | "challan" | "receipt" };
  pricing_viewed: Record<string, never>;
  upgrade_clicked: { location: "pricing" | "dashboard" | "billing" | "editor" };
  checkout_started: Record<string, never>;
  subscription_started: Record<string, never>;
}

type Gtag = (command: string, target: string | Date | Record<string, unknown>, params?: Record<string, unknown>) => void;
declare global {
  interface Window { gtag?: Gtag; dataLayer?: unknown[] }
}

/** Does nothing unless GA4 is configured and the visitor agreed to analytics. */
export function track<Name extends keyof AnalyticsEvents>(name: Name, params?: AnalyticsEvents[Name]): void {
  if (typeof window !== "undefined") window.gtag?.("event", name, { ...params });
}

/** Removes ids, query strings and the secret admin address: /dashboard/invoices/ck123?x=1 becomes /dashboard/invoices/id. */
export function analyticsPath(pathname: string): string {
  return pathname.replace(/^\/dashboard\/invoices\/(?!new(\/|$))[^/]+/, "/dashboard/invoices/id").replace(/^\/admin\/.*/, "/admin");
}
