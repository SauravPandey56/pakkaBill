import Link from "next/link";
import { AuditFeed } from "@/components/admin/audit-line";
import { ColumnChart, TrendChart } from "@/components/charts/charts";
import { CountUp } from "@/components/charts/count-up";
import { Legend } from "@/components/charts/plot";
import { SplitBar } from "@/components/charts/split-bar";
import { chartKey, pointsOf, rupees } from "@/components/dashboard/month-chart";
import { RangeFilter } from "@/components/dashboard/range-filter";
import { Card, Change, PageHead } from "@/components/ui/card";
import { Tag } from "@/components/ui/feedback";
import { Tip } from "@/components/ui/tip";
import { formatInstant, todayInIndia } from "@/lib/dates";
import { formatINR } from "@/lib/money";
import { changePercent, readRange } from "@/lib/ranges";
import { getAdminInsights } from "@/modules/admin/insights";
import { getAdminStats, listAuditLogs, listPayments } from "@/modules/admin/service";
import { accountLabel } from "@/modules/auth/admin-username";
import { adminBase, requirePageAdmin, type AdminParams } from "@/modules/auth/session";
import { PAYMENT_LABELS } from "@/modules/subscription/labels";

const share = (part: number, whole: number) => (whole === 0 ? "None" : `${Math.round((part / whole) * 100)}%`);

export default async function AdminPage({ params, searchParams }: { params: AdminParams; searchParams: Promise<{ range?: string; from?: string; to?: string }> }) {
  await requirePageAdmin(params);
  const base = adminBase()!;
  const range = readRange(await searchParams, todayInIndia());
  const [now, period, recent, admin, security] = await Promise.all([
    getAdminStats(), getAdminInsights(range), listPayments({}), listAuditLogs({ group: "admin" }), listAuditLogs({ group: "security" }),
  ]);
  const points = pointsOf(period.series);
  const more = (href: string, label: string) => <Link href={`${base}${href}`} className="prose-link text-sm font-semibold">{label}</Link>;

  return (
    <>
      <PageHead title="Summary" />
      <div className="grid gap-5 md:grid-cols-6 xl:grid-cols-12">
        <Card title={<span className="flex items-center gap-1">Monthly recurring revenue<Tip about="monthly recurring revenue">What the subscriptions that will renew bring in each month, at the price each was sold for.</Tip></span>} aside={<span className="text-sm text-muted">Today</span>} className="md:col-span-6 xl:col-span-5">
          <p className="figure figure-lead"><CountUp money value={Number(now.mrrPaise)} text={formatINR(now.mrrPaise)} /></p>
          <dl className="num mt-6 grid grid-cols-2 gap-4 border-t border-rule pt-4 text-sm">
            <div><dt>Active subscriptions</dt><dd className="figure mt-1">{now.renewing}</dd></div>
            <div><dt>Ending, will not renew</dt><dd className="figure mt-1">{now.ending}</dd></div>
          </dl>
        </Card>
        <Card i={1} title="Accounts" aside={more("/users", "All users")} className="md:col-span-3 xl:col-span-4">
          <p className="figure mb-5"><CountUp value={now.users} text={String(now.users)} /> <span className="text-sm font-normal text-muted" style={{ fontStretch: "100%" }}>total users</span></p>
          <SplitBar label="Accounts by plan" parts={[
            { name: "On Premium", value: now.premium, label: String(now.premium), note: share(now.premium, now.users), tone: "marigold", href: `${base}/users?plan=premium` },
            { name: "On Free", value: now.free, label: String(now.free), note: share(now.free, now.users), tone: "quiet", href: `${base}/users?plan=free` },
          ]} />
        </Card>
        <Card i={2} title="From Free to Premium" className="md:col-span-3">
          <p className="figure">{share(period.everPaid, now.users)}</p>
          <p className="num mt-2 text-sm">{period.everPaid} of {now.users} accounts have paid at least once.</p>
          <p className="num mt-4 border-t border-rule pt-4 text-sm text-muted">{now.invoices} invoices saved across all accounts.</p>
        </Card>
      </div>

      <h2 className="sr-only">Over time</h2>
      <div className="mb-5 mt-10"><RangeFilter path={base} range={range} /></div>
      <div className="scoped grid gap-5 md:grid-cols-6 xl:grid-cols-12">
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-card bg-rule shadow-card md:col-span-6 lg:grid-cols-4 xl:col-span-12">
          <div className="bg-sheet p-4 sm:p-5"><dt className="text-sm font-semibold text-body">Collected</dt><dd className="figure mt-1.5"><CountUp money value={Number(period.revenue)} text={formatINR(period.revenue)} /></dd><dd className="mt-1.5"><Change percent={changePercent(period.revenue, period.revenueBefore)} /></dd></div>
          <div className="bg-sheet p-4 sm:p-5"><dt className="text-sm font-semibold text-body">New accounts</dt><dd className="figure mt-1.5"><CountUp value={period.joined} text={String(period.joined)} /></dd><dd className="mt-1.5"><Change percent={changePercent(period.joined, period.joinedBefore)} /></dd></div>
          <div className="bg-sheet p-4 sm:p-5"><dt className="text-sm font-semibold text-body">New accounts that paid</dt><dd className="figure mt-1.5">{share(period.joinedAndPaid, period.joined)}</dd><dd className="num mt-1.5 text-sm text-muted">{period.joinedAndPaid} of {period.joined}</dd></div>
          <div className="bg-sheet p-4 sm:p-5"><dt className="text-sm font-semibold text-body">Payments that went through</dt><dd className="figure mt-1.5">{share(period.captured, period.captured + period.failed)}</dd><dd className="num mt-1.5 text-sm text-muted">{period.captured} paid, {period.failed} failed</dd></div>
        </dl>
        <Card i={1} title="Revenue collected" className="md:col-span-6 xl:col-span-8">
          <TrendChart key={chartKey(range)} title="Revenue collected" unit="rupees" empty="No payments in these dates" className="h-56 sm:h-72" points={points}
            series={[{ name: "Collected", tone: "carbon", values: period.series.map((row) => rupees(row.revenue)), labels: period.series.map((row) => formatINR(row.revenue)) }]} />
        </Card>
        <Card i={2} title="Latest payments" aside={more("/payments", "All payments")} className="md:col-span-6 xl:col-span-4">
          {recent.payments.length === 0 ? <p className="text-sm text-muted">Payments appear when Razorpay reports them.</p> : (
            <ol className="grid grid-cols-[minmax(0,1fr)] divide-y divide-rule">
              {recent.payments.slice(0, 5).map((row) => (
                <li key={row.id} className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <span className="min-w-0"><span className="block truncate text-sm font-semibold text-ink">{accountLabel(row.user)}</span><span className="num text-sm text-muted">{formatInstant(row.paidAt ?? row.createdAt)}</span></span>
                  <span className="text-right"><span className="num block font-semibold text-ink">{row.currency === "INR" ? formatINR(BigInt(row.amountPaise)) : row.currency}</span><Tag tone={PAYMENT_LABELS[row.status][1]}>{PAYMENT_LABELS[row.status][0]}</Tag></span>
                </li>
              ))}
            </ol>
          )}
        </Card>
        <Card i={3} title="New accounts" className="md:col-span-3 xl:col-span-6">
          <ColumnChart key={chartKey(range)} title="New accounts" unit="count" empty="Nobody signed up in these dates" className="h-44" points={points}
            series={[{ name: "New accounts", tone: "carbon", values: period.series.map((row) => row.users), labels: period.series.map((row) => String(row.users)) }]} />
        </Card>
        <Card i={4} title="Payment attempts" aside={<Legend series={[{ name: "Paid", tone: "good" }, { name: "Failed", tone: "bad" }]} />} className="md:col-span-3 xl:col-span-6">
          <ColumnChart key={chartKey(range)} title="Payment attempts" unit="count" empty="No payments in these dates" className="h-44" points={points} series={[
            { name: "Paid", tone: "good", values: period.series.map((row) => row.captured), labels: period.series.map((row) => String(row.captured)) },
            { name: "Failed", tone: "bad", values: period.series.map((row) => row.failed), labels: period.series.map((row) => String(row.failed)) },
          ]} />
        </Card>
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card title="Latest admin activity" aside={more("/audit?group=admin", "Audit log")}><AuditFeed logs={admin.logs.slice(0, 5)} empty="No admin has done anything yet." /></Card>
        <Card i={1} title="Latest security events" aside={more("/audit?group=security", "Audit log")}><AuditFeed logs={security.logs.slice(0, 5)} empty="Nothing to report." /></Card>
      </div>
    </>
  );
}
