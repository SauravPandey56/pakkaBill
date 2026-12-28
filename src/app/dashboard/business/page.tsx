import type { Metadata } from "next";
import { BusinessForm } from "@/components/dashboard/business-form";
import { PageHead } from "@/components/ui/card";
import { WhenReady } from "@/components/ui/when-ready";
import { getDb } from "@/lib/db";
import { requirePageUser } from "@/modules/auth/session";
import { getBusiness, listAssets } from "@/modules/business/service";
import { getEntitlements } from "@/modules/subscription/entitlements";

export const metadata: Metadata = { title: "Business profile" };

export default async function BusinessPage() {
  const user = await requirePageUser("/dashboard/business");
  const db = await getDb();
  const [business, assets, { branding }] = await Promise.all([getBusiness(user.id), listAssets(user.id), getEntitlements(db, user.id)]);
  return (
    <>
      <PageHead title="Business profile" note="Fill this in once. Invoices you have already saved do not change." />
      <WhenReady><BusinessForm business={business} assets={assets} branding={branding} /></WhenReady>
    </>
  );
}
