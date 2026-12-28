import Link from "next/link";
import { CountUp } from "@/components/charts/count-up";
import { Legend } from "@/components/charts/plot";
import { RankList, SplitBar } from "@/components/charts/split-bar";
import { QuotaLeaves } from "@/components/dashboard/app-header";
import { InvoiceTable } from "@/components/dashboard/invoice-table";
import { InvoiceCountChart, MoneyChart } from "@/components/dashboard/month-chart";
import { RangeFilter } from "@/components/dashboard/range-filter";
import { UpgradeLink } from "@/components/marketing/tracked";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, Change, PageHead } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { TextField } from "@/components/ui/field";
import { Icon, type IconName } from "@/components/ui/icons";
import { Tip } from "@/components/ui/tip";
import { PREMIUM_PRICE_LABEL } from "@/config/plans";
import { formatInstant, todayInIndia } from "@/lib/dates";
import { getDb } from "@/lib/db";
import { formatINR } from "@/lib/money";
import { changePercent, readRange } from "@/lib/ranges";
import { requirePageUser } from "@/modules/auth/session";
import { getInsights, getOutstanding } from "@/modules/invoice/insights";
import { getUsage } from "@/modules/invoice/quota";
import { listInvoices } from "@/modules/invoice/service";
import { getEntitlements } from "@/modules/subscription/entitlements";
import { refundThatEndedPremium } from "@/modules/subscription/service";

const bills = (count: number) => `${count} invoice${count === 1 ? "" : "s"}`;
const ACTIONS: [string, string, IconName][] = [
  ["/quotation-generator", "Quotation", "tag"], ["/receipt-generator", "Receipt", "stamp"], ["/proforma-invoice-generator", "Proforma invoice", "invoice"], ["/delivery-challan-generator", "Delivery challan", "truck"],
];

function PlanCard({ used, limit, paidUntil, refundedAt, className }: { used: number; limit: number | null; paidUntil: Date | null; refundedAt: Date | null; className: string }) {
  return (
    <Card i={2} title="Your plan" aside={<Link href="/dashboard/billing" className="prose-link text-sm font-semibold">Billing</Link>} className={`flex flex-col md:col-span-3 ${className}`}>
      {limit !== null ? (
        <>
          <QuotaLeaves used={Math.min(used, limit)} limit={limit} />
          <p className="mt-3 text-ink"><strong className="num">{Math.max(0, limit - used)} of {limit} free invoices left</strong> this month. Resets on the 1st.</p>
          {refundedAt && <p className="mt-2 text-sm">Premium ended on {formatInstant(refundedAt)}, when your payment was refunded in full.</p>}
          <UpgradeLink location="dashboard" href="/dashboard/billing" className={`${buttonClass({ variant: "quiet", size: "sm" })} mt-4 self-start`}>Premium, {PREMIUM_PRICE_LABEL} a month</UpgradeLink>
        </>
      ) : (
        <>
          <p className="figure">{used} <span className="text-sm font-normal text-muted" style={{ fontStretch: "100%" }}>saved this month, drafts included</span></p>
          <p className="mt-3 text-ink"><strong>Premium, with no limit.</strong>{paidUntil && ` Paid until ${formatInstant(paidUntil)}.`}</p>
          <Link href="/dashboard/business" className={`${buttonClass({ variant: "quiet", size: "sm" })} mt-4 self-start`}>Logo and branding</Link>
        </>
      )}
    </Card>
  );
}

const QuickActions = ({ className }: { className: string }) => (
  <Card i={1} title="Make something else" className={`md:col-span-3 ${className}`}>
    <ul className="grid gap-1 max-md:grid-cols-2">
      {ACTIONS.map(([href, label, icon]) => <li key={href}><Link href={href} prefetch={false} className="-mx-2 flex min-h-10 items-center gap-3 rounded-control px-2 text-sm font-semibold text-ink hover:bg-leaf"><Icon name={icon} className="size-5 text-muted" />{label}</Link></li>)}
    </ul>
  </Card>
);

export default async function OverviewPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string }> }) {
  const user = await requirePageUser("/dashboard");
  const range = readRange(await searchParams, todayInIndia());
  const db = await getDb();
  const [open, stats, recent, entitlements, used, refund] = await Promise.all([
    getOutstanding(user.id), getInsights(user.id, range), listInvoices(user.id), getEntitlements(db, user.id), getUsage(db, user.id),
    refundThatEndedPremium(user.id),
  ]);
  const plan = { used, limit: entitlements.monthlyInvoiceLimit, paidUntil: entitlements.paidUntil, refundedAt: refund?.refundedAt ?? null };

  if (recent.total === 0) {
    return (
      <>
        <PageHead title="Overview" />
        <div className="grid gap-5 md:grid-cols-6 xl:grid-cols-12">
          <div className="md:col-span-6 xl:col-span-12">
            <EmptyState title="No invoices yet" action={<div className="flex flex-wrap gap-2"><Link href="/dashboard/invoices/new" className={buttonClass()}>Make your first invoice</Link><Link href="/dashboard/business" className={buttonClass({ variant: "quiet" })}>Add business details</Link></div>}>
              What you have billed, what is still unpaid and who your best customers are will show up here. Adding your business details first saves typing later.
            </EmptyState>
          </div>
          <QuickActions className="xl:col-span-6" />
          <PlanCard {...plan} className="xl:col-span-6" />
        </div>
      </>
    );
  }

  const owed = open.upcoming.total + open.overdue.total;
  const gst = stats.gst.cgst + stats.gst.sgst + stats.gst.igst;
  const average = stats.billed.count ? stats.billed.total / BigInt(stats.billed.count) : 0n;
  return (
    <>
      <PageHead title="Overview"><Link href="/dashboard/invoices/new" className={`${buttonClass()} lg:hidden`}><Icon name="plus" /> New invoice</Link></PageHead>

      <div className="grid gap-5 md:grid-cols-6 xl:grid-cols-12">
        <Card title="Waiting to be paid" aside={<span className="text-sm text-muted">Today, across all dates</span>} className="md:col-span-6 xl:col-span-5">
          <p className="figure figure-lead mb-5"><CountUp money value={Number(owed)} text={formatINR(owed)} /></p>
          <SplitBar label="Unpaid invoices" parts={[
            { name: "Overdue", value: open.overdue.total, label: formatINR(open.overdue.total), note: bills(open.overdue.count), tone: "bad", href: "/dashboard/invoices?status=OVERDUE&sort=due&direction=asc" },
            { name: "Not due yet", value: open.upcoming.total, label: formatINR(open.upcoming.total), note: bills(open.upcoming.count), tone: "carbon", href: "/dashboard/invoices?status=ISSUED" },
          ]} />
        </Card>
        <QuickActions className="xl:col-span-3" />
        <PlanCard {...plan} className="xl:col-span-4" />
      </div>

      <h2 className="sr-only">Your business over time</h2>
      <div className="mb-5 mt-10"><RangeFilter path="/dashboard" range={range} /></div>

      <div className="scoped grid gap-5 md:grid-cols-6 xl:grid-cols-12">
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-card bg-rule shadow-card md:col-span-6 lg:grid-cols-4 xl:col-span-12">
          {([
            ["Invoiced", stats.billed.total, bills(stats.billed.count), changePercent(stats.billed.total, stats.billedBefore.total), "Everything you billed in these dates, paid or not. Drafts and cancelled invoices are left out."],
            ["Collected", stats.collected, "By the day it was paid", changePercent(stats.collected, stats.collectedBefore), "Counted on the day you marked an invoice as paid, whenever it was billed."],
            ["Average invoice", average, `Across ${bills(stats.billed.count)}`, undefined, undefined],
            ["GST charged", gst, `On ${formatINR(stats.gst.taxable)} of taxable value`, undefined, undefined],
          ] as const).map(([label, value, note, percent, help]) => (
            <div key={label} className="bg-sheet p-4 sm:p-5">
              <dt className="flex min-h-6 items-center gap-1 text-sm font-semibold text-body">{label}{help && <Tip about={label.toLowerCase()}>{help}</Tip>}</dt>
              <dd className="@container mt-1.5"><span className="figure figure-fit block" style={{ "--chars": formatINR(value).length } as React.CSSProperties}><CountUp money value={Number(value)} text={formatINR(value)} /></span></dd>
              <dd className="mt-1.5">{percent === undefined ? <span className="text-sm text-muted">{note}</span> : <Change percent={percent} />}</dd>
            </div>
          ))}
        </dl>

        <Card i={1} title="Invoiced and collected" aside={<Legend series={[{ name: "Invoiced", tone: "carbon" }, { name: "Collected", tone: "marigold" }]} />} className="md:col-span-6 xl:col-span-8">
          <MoneyChart series={stats.series} range={range} />
          {stats.undated.count > 0 && <p className="mt-3 text-sm text-muted">{bills(stats.undated.count)} worth {formatINR(stats.undated.total)} {stats.undated.count === 1 ? "was" : "were"} marked paid before payment dates were kept, so {stats.undated.count === 1 ? "it is" : "they are"} not on the collected line.</p>}
        </Card>
        <div className="grid content-start gap-5 md:col-span-6 md:grid-cols-2 xl:col-span-4 xl:grid-cols-1 xl:content-stretch">
        <Card i={2} title="Where these invoices stand">
          <SplitBar label="Invoices in these dates" parts={[
            { name: "Paid", value: stats.paid.total, label: formatINR(stats.paid.total), note: stats.paid.count, tone: "good" },
            { name: "Not due yet", value: stats.waiting.total, label: formatINR(stats.waiting.total), note: stats.waiting.count, tone: "carbon" },
            { name: "Overdue", value: stats.overdue.total, label: formatINR(stats.overdue.total), note: stats.overdue.count, tone: "bad" },
          ]} />
          <p className="num mt-4 border-t border-rule pt-4 text-sm">Not counted: {stats.drafts} draft{stats.drafts === 1 ? "" : "s"} and {stats.cancelled} cancelled.</p>
        </Card>
        <Card i={3} title={<span className="flex items-center gap-1">GST by type<Tip about="GST by type">What you charged, not what you owe. Input tax credit is not taken off.</Tip></span>}>
          <SplitBar label="GST charged" parts={[
            { name: "CGST", value: stats.gst.cgst, label: formatINR(stats.gst.cgst), tone: "carbon" },
            { name: "SGST", value: stats.gst.sgst, label: formatINR(stats.gst.sgst), tone: "marigold" },
            { name: "IGST", value: stats.gst.igst, label: formatINR(stats.gst.igst), tone: "rose" },
          ]} />
        </Card>
        </div>

        <Card i={4} title="Top customers" className="md:col-span-3 xl:col-span-6">
          {stats.customers.length === 0 ? <p className="text-sm text-muted">No customers in these dates.</p>
            : <RankList rows={stats.customers.map((row) => ({ name: row.name, value: row.total, label: formatINR(row.total), note: `${bills(row.count)}, ${row.due > 0n ? `${formatINR(row.due)} unpaid` : "all paid"}` }))} />}
        </Card>
        <Card i={5} title="Invoices made" className="md:col-span-3 xl:col-span-6"><InvoiceCountChart series={stats.series} range={range} /></Card>
      </div>

      <Card i={3} title="Recent invoices" className="mt-5" aside={<Link href="/dashboard/invoices" className="prose-link text-sm font-semibold">All invoices</Link>}>
        <form role="search" action="/dashboard/invoices" className="mb-4 flex max-w-md items-end gap-2">
          <TextField bare label="Find an invoice" name="find" type="search" placeholder="Customer or invoice number" maxLength={100} className="flex-1" />
          <Button type="submit" variant="quiet"><Icon name="search" /> Find</Button>
        </form>
        <InvoiceTable invoices={recent.invoices.slice(0, 6)} today={todayInIndia()} />
      </Card>
    </>
  );
}
