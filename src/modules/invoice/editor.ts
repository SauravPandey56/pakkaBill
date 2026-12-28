import "server-only";
import { getDb } from "@/lib/db";
import { getBusiness, listAssets } from "@/modules/business/service";
import { getEntitlements } from "@/modules/subscription/entitlements";
import { getUsage } from "./quota";
import { listTemplates, recentCustomers } from "./service";

/** What the editor screen needs besides the invoice itself. */
export async function editorContext(userId: string) {
  const db = await getDb();
  const [business, assets, entitlements, used, past, templates] = await Promise.all([
    getBusiness(userId), listAssets(userId), getEntitlements(db, userId), getUsage(db, userId), recentCustomers(userId), listTemplates(),
  ]);
  const limit = entitlements.monthlyInvoiceLimit;
  return {
    business, past, templates,
    remaining: limit === null ? null : Math.max(0, limit - used),
    plan: {
      watermark: entitlements.watermark,
      premiumTemplates: entitlements.premiumTemplates,
      brandColor: (entitlements.branding && business?.brandColor) || undefined,
      logoUrl: entitlements.branding && assets.LOGO ? `/api/business/assets/logo?v=${assets.LOGO}` : null,
      signatureUrl: assets.SIGNATURE ? `/api/business/assets/signature?v=${assets.SIGNATURE}` : null,
    },
  };
}
