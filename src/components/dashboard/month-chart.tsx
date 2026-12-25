import { ColumnChart, TrendChart } from "@/components/charts/charts";
import { formatINR } from "@/lib/money";
import { bucketLabel, type DateRange } from "@/lib/ranges";
import type { Insights } from "@/modules/invoice/insights";

/** Axis words for a run of days or months, and rupees for placing the marks. Shared with the admin charts. */
export const pointsOf = (series: { key: string }[]) => series.map(({ key }) => ({ short: bucketLabel(key, "short"), long: bucketLabel(key, "long") }));
export const rupees = (paise: bigint) => Number(paise) / 100;
/** A new range draws a new chart. */
export const chartKey = (range: DateRange) => `${range.from}${range.to}`;

export const MoneyChart = ({ series, range }: { series: Insights["series"]; range: DateRange }) => (
  <TrendChart key={chartKey(range)} title="Invoiced and collected" unit="rupees" empty="Nothing invoiced or collected in these dates" className="h-56 sm:h-72 xl:h-88" points={pointsOf(series)} series={[
    { name: "Invoiced", tone: "carbon", values: series.map((row) => rupees(row.invoiced)), labels: series.map((row) => formatINR(row.invoiced)) },
    { name: "Collected", tone: "marigold", values: series.map((row) => rupees(row.collected)), labels: series.map((row) => formatINR(row.collected)) },
  ]} />
);

export const InvoiceCountChart = ({ series, range }: { series: Insights["series"]; range: DateRange }) => (
  <ColumnChart key={chartKey(range)} title="Invoices made" unit="count" empty="No invoices in these dates" className="h-60" points={pointsOf(series)}
    series={[{ name: "Invoices", tone: "carbon", values: series.map((row) => row.count), labels: series.map((row) => String(row.count)) }]} />
);
