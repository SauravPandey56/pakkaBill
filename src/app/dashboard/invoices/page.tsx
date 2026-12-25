import type { Metadata } from "next";
import Link from "next/link";
import { InvoiceTable, type TableSort } from "@/components/dashboard/invoice-table";
import { Button, buttonClass } from "@/components/ui/button";
import { PageHead } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { Strip } from "@/components/ui/strip";
import { TextField } from "@/components/ui/field";
import { Icon } from "@/components/ui/icons";
import { Pagination } from "@/components/ui/pagination";
import { isIsoDate, todayInIndia } from "@/lib/dates";
import { requirePageUser } from "@/modules/auth/session";
import { INVOICE_SORTS, listInvoices, type InvoiceFilters } from "@/modules/invoice/service";

export const metadata: Metadata = { title: "Invoices" };

const PATH = "/dashboard/invoices";
const STATUSES = { ISSUED: "Unpaid", OVERDUE: "Overdue", PAID: "Paid", DRAFT: "Drafts", CANCELLED: "Cancelled" } as const;

// The search word is called "find": GA4 collects a parameter named "search" by itself, and this one holds customers' names.
type Query = Partial<Record<"find" | "status" | "from" | "to" | "page" | "sort" | "direction", string | string[]>>;
const one = (value: string | string[] | undefined) => (typeof value === "string" && value !== "" ? value : undefined);
const date = (value: string | string[] | undefined) => { const text = one(value); return text && isIsoDate(text) ? text : undefined; };
const listed = <Key extends string>(list: Record<Key, unknown>, value: string | string[] | undefined) => { const text = one(value); return text && Object.hasOwn(list, text) ? (text as Key) : undefined; };

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<Query> }) {
  const user = await requirePageUser(PATH);
  const query = await searchParams;
  const filters = { find: one(query.find)?.slice(0, 100), status: listed(STATUSES, query.status), from: date(query.from), to: date(query.to) };
  const sort = listed(INVOICE_SORTS, query.sort) ?? "date";
  const direction: InvoiceFilters["direction"] = query.direction === "asc" ? "asc" : "desc";
  const { find, ...rest } = filters;
  const { invoices, page, pages, total } = await listInvoices(user.id, { ...rest, search: find, sort, direction, page: Number(one(query.page)) || 1 });
  const filtered = Object.values(filters).some(Boolean);

  const chosen = { ...filters, ...((sort !== "date" || direction !== "desc") && { sort, direction }) };
  const address = (change: Record<string, string | undefined>) => {
    const params = new URLSearchParams(Object.entries({ ...chosen, ...change }).filter((entry): entry is [string, string] => Boolean(entry[1])));
    return `${PATH}${params.size ? `?${params}` : ""}`;
  };
  // Names start from A, the rest from the newest or largest. Choosing the same column again turns it round.
  const turn = (key: TableSort["key"]) => address({ sort: key, direction: key === sort ? (direction === "asc" ? "desc" : "asc") : key === "customer" ? "asc" : "desc" });
  const links = { date: turn("date"), due: turn("due"), customer: turn("customer"), amount: turn("amount") };

  return (
    <>
      <PageHead title="Invoices"><Link href="/dashboard/invoices/new" className={`${buttonClass()} lg:hidden`}><Icon name="plus" /> New invoice</Link></PageHead>
      {total === 0 && !filtered && page === 1 ? (
        <EmptyState title="No invoices yet" action={<Link href="/dashboard/invoices/new" className={buttonClass()}>Make your first invoice</Link>}>Every invoice you save is kept here, on any plan.</EmptyState>
      ) : (
        <div className="card">
          <Strip current={filters.status ?? ""} aria-label="Status" className="gap-1 border-b border-rule px-3 sm:px-4">
            {[[undefined, "All"] as const, ...(Object.entries(STATUSES) as [string, string][])].map(([key, label]) => (
              <Link key={label} href={address({ status: key })} scroll={false} aria-current={filters.status === key ? "page" : undefined} className="inline-flex min-h-12 items-center whitespace-nowrap border-b-[3px] border-transparent px-3 pt-1 text-sm font-semibold text-body hover:text-ink aria-[current=page]:border-ink aria-[current=page]:text-ink">{label}</Link>
            ))}
          </Strip>
          <form role="search" className="grid grid-cols-2 items-end gap-3 p-4 sm:p-6 lg:grid-cols-[2fr_1fr_1fr_auto]">
            {(["status", "sort", "direction"] as const).map((name) => name in chosen && chosen[name] && <input key={name} type="hidden" name={name} value={chosen[name]} />)}
            <TextField label="Search" name="find" type="search" placeholder="Customer or number" maxLength={100} defaultValue={filters.find} className="col-span-2 lg:col-span-1" />
            <TextField label="From" name="from" type="date" defaultValue={filters.from} />
            <TextField label="To" name="to" type="date" defaultValue={filters.to} />
            <div className="flex gap-2">
              <Button type="submit" variant="quiet">Apply</Button>
              {filtered && <Link href={PATH} className={buttonClass({ variant: "plain" })}>Clear</Link>}
            </div>
          </form>
          <div className="px-4 pb-5 sm:px-6">
            {invoices.length > 0 ? (
              <>
                <InvoiceTable invoices={invoices} today={todayInIndia()} sort={{ key: sort, direction: direction!, links }} />
                <Pagination page={page} pages={pages} total={total} noun="invoice" path={PATH} query={chosen} />
              </>
            ) : (
              <EmptyState title="Nothing matches" action={<Link href={PATH} className={buttonClass({ variant: "quiet" })}>Show all invoices</Link>}>No invoice fits these filters. Try a shorter search or a wider range of dates.</EmptyState>
            )}
          </div>
        </div>
      )}
    </>
  );
}
