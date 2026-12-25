import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InvoiceEditor } from "@/components/invoice/invoice-editor";
import { WhenReady } from "@/components/ui/when-ready";
import { AppError } from "@/lib/errors";
import { requirePageUser } from "@/modules/auth/session";
import { editorContext } from "@/modules/invoice/editor";
import { getInvoice } from "@/modules/invoice/service";

export const metadata: Metadata = { title: "Invoice" };

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const [{ id }, { created }] = await Promise.all([params, searchParams]);
  const user = await requirePageUser(`/dashboard/invoices/${encodeURIComponent(id)}`);
  const [invoice, { business, ...context }] = await Promise.all([
    getInvoice(user.id, id).catch((error: unknown) => { if (error instanceof AppError && error.status === 404) notFound(); throw error; }),
    editorContext(user.id),
  ]);
  return <WhenReady><InvoiceEditor key={id} id={id} {...context} hasProfile={business !== null} initial={invoice.input} issuedNumber={invoice.issuedNumber} justCreated={created === "1"} /></WhenReady>;
}
