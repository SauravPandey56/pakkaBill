/** Entitlements per plan. The server reads this table for every permission and quota check. */
export const PLANS = {
  FREE: {
    name: "Free",
    monthlyInvoiceLimit: 5,
    watermark: true,
    branding: false,
    premiumTemplates: false,
  },
  PREMIUM: {
    name: "Premium",
    monthlyInvoiceLimit: null,
    watermark: false,
    branding: true,
    premiumTemplates: true,
  },
} as const satisfies Record<string, PlanEntitlements>;

export interface PlanEntitlements {
  name: string;
  /** Null means unlimited. */
  monthlyInvoiceLimit: number | null;
  watermark: boolean;
  branding: boolean;
  premiumTemplates: boolean;
}

export type PlanKey = keyof typeof PLANS;

export const FREE_INVOICE_LIMIT = PLANS.FREE.monthlyInvoiceLimit;
export const PREMIUM_PRICE_PAISE = 24_900;
export const PREMIUM_PRICE_LABEL = "₹249";
/** Quota months and "today" are always measured in Indian Standard Time. */
export const BUSINESS_TIME_ZONE = "Asia/Kolkata";
