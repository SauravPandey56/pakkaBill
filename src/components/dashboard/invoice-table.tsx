"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { InvoiceStatusTag, Notice } from "@/components/ui/feedback";
import { Icon } from "@/components/ui/icons";
import { api, downloadFile, messageOf } from "@/lib/api-client";
import { formatIsoDate } from "@/lib/dates";
import { formatINR, parseDecimal } from "@/lib/money";
import { track } from "@/modules/analytics/events";
import type { InvoiceInput } from "@/modules/documents/schema";

export interface InvoiceRow { id: string; number: string; customerName: string; issueDate: string; dueDate: string | null; status: InvoiceInput["status"]; grandTotal: string }

type SortKey = "date" | "due" | "customer" | "amount";
export interface TableSort { key: SortKey; direction: "asc" | "desc"; /** The page's address for a sort, with its filters kept. */ links: Record<SortKey, string> }

/** A column head. Where the list can be sorted it is a link, and says which way it is sorted now. */
function Head({ lead, name, by, sort, className = "" }: { lead?: string; name: string; by: SortKey; sort?: TableSort; className?: string }) {
  const active = sort?.key === by;
  return (
    <th scope="col" aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : undefined} className={className}>
      {lead}{sort ? <Link href={sort.links[by]} scroll={false} className="inline-flex items-center gap-1 hover:underline">{name}<Icon name={active && sort.direction === "asc" ? "up" : "down"} className={`size-3.5 ${active ? "" : "text-edge"}`} /></Link> : name}
    </th>
  );
}

export function InvoiceTable({ invoices, today, sort }: { invoices: InvoiceRow[]; today: string; sort?: TableSort }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState("");

  async function act(key: string, action: () => Promise<void>) {
    setBusy(key);
    setError(null);
    setDone("");
    try {
      await action();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(null);
    }
  }
  const download = (id: string) => act(`pdf${id}`, async () => { await downloadFile(`/api/invoices/${id}/pdf`); track("pdf_downloaded", { document: "invoice" }); });
  const markPaid = ({ id, number }: InvoiceRow) => act(`paid${id}`, async () => { await api("PATCH", `/api/invoices/${id}/status`, { status: "PAID" }); setDone(`${number} is marked as paid.`); router.refresh(); });

  return (
    <>
      {error && <div className="mb-3"><Notice tone="error">{error}</Notice></div>}
      <p role="status" className="mb-3 text-sm font-semibold text-success empty:hidden">{done}</p>
      <table className="table">
        <thead>
          <tr>
            <Head lead="Invoice, " name="customer" by="customer" sort={sort} className="whitespace-normal! max-sm:pl-0!" />
            <Head name="Date" by="date" sort={sort} className="max-md:hidden" />
            <Head name="Due" by="due" sort={sort} className="max-xl:hidden" />
            <th scope="col" className="max-sm:hidden">Status</th>
            <Head name="Amount" by="amount" sort={sort} className="text-right! max-sm:px-1!" />
            <th scope="col" className="text-right! max-sm:px-0!"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {invoices.map((invoice) => {
            const overdue = invoice.dueDate !== null && invoice.dueDate < today;
            const unpaid = invoice.status === "ISSUED";
            const paidButton = (className: string) => unpaid && <Button variant="plain" size="sm" className={`whitespace-nowrap ${className}`} busy={busy === `paid${invoice.id}`} disabled={busy !== null} onClick={() => void markPaid(invoice)}>Mark paid <span className="sr-only">{invoice.number}</span></Button>;
            return (
              <tr key={invoice.id} className="hover:bg-leaf">
                <td className="w-full max-w-0 max-sm:pl-0! sm:w-auto sm:max-w-none">
                  <Link href={`/dashboard/invoices/${invoice.id}`} className="num font-semibold text-ink underline decoration-rule hover:decoration-ink">{invoice.number}</Link>
                  <span className="line-clamp-2 wrap-anywhere sm:line-clamp-none">{invoice.customerName}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-2 xl:hidden">
                    <span className="sm:hidden"><InvoiceStatusTag status={invoice.status} overdue={overdue} /></span>
                    {unpaid && invoice.dueDate && <span className="num text-xs text-muted">Due {formatIsoDate(invoice.dueDate)}</span>}
                  </span>
                  {paidButton("mt-2 border-edge! md:hidden")}
                </td>
                <td className="num whitespace-nowrap max-md:hidden">{formatIsoDate(invoice.issueDate)}</td>
                <td className="num whitespace-nowrap max-xl:hidden">{invoice.dueDate ? formatIsoDate(invoice.dueDate) : "None"}</td>
                <td className="max-sm:hidden"><InvoiceStatusTag status={invoice.status} overdue={overdue} /></td>
                <td className="num whitespace-nowrap text-right font-semibold text-ink max-sm:px-1!">{formatINR(parseDecimal(invoice.grandTotal, 2)!)}</td>
                <td className="py-1.5! max-sm:px-0!">
                  <div className="flex justify-end gap-1">
                    {paidButton("max-md:hidden")}
                    <Button variant="plain" size="sm" busy={busy === `pdf${invoice.id}`} disabled={busy !== null} onClick={() => void download(invoice.id)} aria-label={`Download ${invoice.number} as PDF`}>{busy !== `pdf${invoice.id}` && <Icon name="download" />}<span className="max-md:hidden">PDF</span></Button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
