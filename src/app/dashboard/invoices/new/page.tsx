import type { Metadata } from "next";
import { NewInvoiceEditor } from "@/components/invoice/invoice-editor";
import { WhenReady } from "@/components/ui/when-ready";
import { todayInIndia } from "@/lib/dates";
import { requirePageUser } from "@/modules/auth/session";
import { blankInvoice } from "@/modules/documents/blank";
import { editorContext } from "@/modules/invoice/editor";
import { suggestInvoiceNumber } from "@/modules/invoice/service";

export const metadata: Metadata = { title: "New invoice" };

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const fromDraft = (await searchParams).from === "draft";
  const user = await requirePageUser(`/dashboard/invoices/new${fromDraft ? "?from=draft" : ""}`);
  const [{ business, ...context }, number] = await Promise.all([editorContext(user.id), suggestInvoiceNumber(user.id)]);
  return <WhenReady><NewInvoiceEditor {...context} fromDraft={fromDraft} hasProfile={business !== null} initial={blankInvoice({ business, number, today: todayInIndia() })} /></WhenReady>;
}
