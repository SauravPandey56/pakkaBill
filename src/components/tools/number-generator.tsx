"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Chips, SelectField, TextField } from "@/components/ui/field";
import { Icon } from "@/components/ui/icons";
import { useHydrated } from "@/hooks/use-hydrated";
import { saveFile } from "@/lib/api-client";
import { financialYear, isIsoDate, todayInIndia } from "@/lib/dates";
import { numberSeries, type NumberPattern } from "@/modules/invoice/numbering";
import { CopyButton, PrintButton, Swatch, Ticket, useToolUse } from "./calculator-parts";

const MAX_LENGTH = 16;
const wholeNumber = (value: string, min: number, max: number) => (/^\d{1,9}$/.test(value) && Number(value) >= min && Number(value) <= max ? Number(value) : null);

type Pattern = Omit<NumberPattern, "start">;
const PATTERNS: Pattern[] = [
  { prefix: "INV", period: "FY_LONG", separator: "/", digits: 4 },
  { prefix: "INV", period: "FY_SHORT", separator: "-", digits: 4 },
  { prefix: "", period: "YEAR_MONTH", separator: "-", digits: 3 },
];

const PERIOD_NAMES = { FY_LONG: "Financial year", FY_SHORT: "Financial year", YEAR_MONTH: "Year and month", NONE: "" } as const;
const TONES = { prefix: "bg-canary", period: "bg-pink", serial: "bg-sheet", joint: "bg-leaf" } as const;

/** Splits a number back into its parts, so each box can wear the colour of the setting behind it. */
function anatomy(number: string, { prefix, separator }: Pattern, serial: number) {
  const serialStart = number.length - serial;
  const periodStart = prefix ? prefix.length + separator.length : 0;
  return Array.from(number, (character, i): { character: string; part: keyof typeof TONES } => ({
    character,
    part: i < prefix.length ? "prefix" : i >= serialStart ? "serial" : i >= periodStart && i < serialStart - separator.length ? "period" : "joint",
  }));
}

function Generator({ today }: { today: string }) {
  const [pattern, setPattern] = useState(PATTERNS[0]!);
  const [date, setDate] = useState(today);
  const [start, setStart] = useState("1");
  const [count, setCount] = useState("10");
  useToolUse("invoice-number-generator", pattern, date, start, count);
  const change = (patch: Partial<Pattern>) => setPattern({ ...pattern, ...patch });

  const { prefix, separator, period, digits } = pattern;
  const startValue = wholeNumber(start, 1, 999_999_999);
  const countValue = wholeNumber(count, 1, 100);
  const prefixError = /^[A-Za-z0-9/-]*$/.test(prefix) ? undefined : "Use only letters, digits, - and /";
  const dateError = isIsoDate(date) ? undefined : "Pick a date";
  const ready = startValue !== null && countValue !== null && !prefixError && !dateError;
  const seriesOf = (chosen: Pattern, from: number, length: number) => numberSeries({ ...chosen, start: from }, date, financialYear(date), length);
  const series = ready ? seriesOf(pattern, startValue, countValue) : [];
  const longest = Math.max(0, ...series.map((number) => number.length));
  const tooLong = longest > MAX_LENGTH;
  const next = series[0] ?? "";
  const cells = anatomy(next, pattern, ready ? String(startValue).padStart(digits, "0").length : 0);
  const legend = (["prefix", "period", "serial"] as const).map((part) => ({ part, text: cells.filter((cell) => cell.part === part).map((cell) => cell.character).join("") })).filter(({ text }) => text);
  const names = { prefix: "Your prefix", period: PERIOD_NAMES[period], serial: "Running number" };
  const usable = ready && !tooLong;

  return (
    <Ticket>
      <div className="p-5 sm:p-8 lg:p-10">
        <h2 className="font-semibold text-ink">Your next invoice</h2>
        <p className="sr-only" aria-live="polite">{next}</p>
        <div aria-hidden="true" className="num mt-3 grid grid-cols-[repeat(16,minmax(0,1fr))] gap-y-2">
          {Array.from({ length: Math.max(MAX_LENGTH, cells.length) }, (_, i) => {
            const cell = cells[i];
            return <span key={i} className={`-mr-[1.5px] grid h-11 place-items-center border-[1.5px] pt-1 text-lead font-extrabold sm:h-16 sm:text-title lg:h-20 lg:text-[2.25rem] ${i >= MAX_LENGTH ? "relative border-error bg-error-pale text-error" : cell ? `relative border-ink text-ink ${TONES[cell.part]}` : "border-rule"}`}>{cell?.character}</span>;
          })}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
          <p role="status" className={`flex items-center gap-2 font-semibold ${!ready ? "text-muted" : tooLong ? "text-error" : "text-success"}`}>
            {ready && <Icon name={tooLong ? "alert" : "check"} />}
            {!ready ? "Fix the marked field to see the number" : tooLong ? `${longest} characters. GST allows ${MAX_LENGTH}. Shorten the prefix or period.` : `${longest} of ${MAX_LENGTH} characters. Fits GST Rule 46.`}
          </p>
          <ul className="num flex flex-wrap gap-x-6 gap-y-1 text-sm">{legend.map(({ part, text }) => <li key={part} className="flex items-center gap-2"><Swatch tone={TONES[part]} />{names[part]} <strong className="break-all text-ink">{text}</strong></li>)}</ul>
        </div>
      </div>

      <div className="grid border-t-2 border-dashed border-ink lg:grid-cols-[7fr_5fr]">
        <div className="no-print grid content-start gap-6 p-5 sm:p-8 lg:p-10">
          {!dateError && <Chips legend="Start from a pattern" name="number-pattern" value={String(PATTERNS.findIndex((option) => JSON.stringify(option) === JSON.stringify(pattern)))} onChange={(index) => setPattern(PATTERNS[Number(index)]!)}
            options={PATTERNS.map((option, i) => ({ value: String(i), label: seriesOf(option, 1, 1)[0]! }))} />}
          <div className="grid grid-cols-2 gap-x-4 gap-y-5">
            <TextField label="Starts with" value={prefix} maxLength={10} spellCheck={false} error={prefixError} onChange={(e) => change({ prefix: e.target.value.toUpperCase() })} />
            <SelectField label="Separator" value={separator} onChange={(e) => change({ separator: e.target.value as Pattern["separator"] })}><option value="/">Slash /</option><option value="-">Hyphen -</option><option value="">None</option></SelectField>
            <SelectField label="Period" className="max-sm:col-span-2" value={period} onChange={(e) => change({ period: e.target.value as Pattern["period"] })}>
              <option value="FY_LONG">Financial year, like 2026-27</option><option value="FY_SHORT">Short year, like 2627</option><option value="YEAR_MONTH">Year and month, like 202612</option><option value="NONE">Leave out</option>
            </SelectField>
            <TextField label="For invoices dated" className="max-sm:col-span-2" type="date" value={date} error={dateError} onChange={(e) => setDate(e.target.value)} />
            <TextField label="First number" inputMode="numeric" value={start} maxLength={9} error={startValue === null ? "Enter a whole number from 1" : undefined} onChange={(e) => setStart(e.target.value)} />
            <SelectField label="Digits" value={digits} onChange={(e) => change({ digits: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n === 1 ? "No leading zeros" : `${n}, like ${"1".padStart(n, "0")}`}</option>)}</SelectField>
            <TextField label="How many" inputMode="numeric" value={count} maxLength={3} error={countValue === null ? "Enter 1 to 100" : undefined} onChange={(e) => setCount(e.target.value)} />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-5 border-t border-rule bg-leaf p-5 sm:p-8 lg:border-l-2 lg:border-t-0 lg:border-dashed lg:border-l-ink lg:p-10">
          <h2 className="title">The series</h2>
          {usable
            ? <ol tabIndex={0} aria-label="The series" className="num max-h-80 overflow-y-auto border-y-[1.5px] border-ink bg-sheet print:max-h-none">{series.map((number) => <li key={number} className="border-b border-rule px-4 py-2 font-semibold text-ink last:border-0">{number}</li>)}</ol>
            : <p className="border-y-[1.5px] border-ink bg-sheet px-4 py-6">The list appears here once the number fits.</p>}
          <div className="no-print flex flex-wrap gap-2">
            <CopyButton label="Copy the list" disabled={!usable} text={series.join("\n")} />
            <Button variant="quiet" disabled={!usable} onClick={() => saveFile(new Blob([["Invoice number", ...series].join("\r\n")], { type: "text/csv" }), "invoice-numbers.csv")}><Icon name="download" /> Download CSV</Button>
            <PrintButton disabled={!usable} />
          </div>
        </div>
      </div>
    </Ticket>
  );
}

/** The page is prerendered, so today's date is filled in once the browser takes over. */
export function NumberGenerator() {
  const hydrated = useHydrated();
  return <Generator key={String(hydrated)} today={hydrated ? todayInIndia() : "2026-04-01"} />;
}
