"use client";

import { Tag } from "@/components/ui/feedback";
import { templateStyle } from "@/modules/documents/templates";
import type { TemplateOption } from "@/modules/invoice/service";

/** The template's own layout switches, drawn small: where the name sits, and how the table is ruled. */
function Thumb({ templateKey, color }: { templateKey: string; color?: string }) {
  const { header, table, dense } = templateStyle(templateKey);
  const brand = { fill: color ?? "var(--color-ink)" };
  const rows = Array.from({ length: dense ? 7 : 4 }, (_, i) => 30 + i * (dense ? 4.6 : 8));
  return (
    <svg viewBox="0 0 60 84" aria-hidden="true" className="h-[5.25rem] w-15 shrink-0 rounded-[3px] bg-sheet shadow-card">
      {header === "band" && <rect width="60" height="17" style={brand} />}
      {header === "centered" ? <path d="M18 7h24v3H18zM23 12h14v1.5H23z" style={brand} /> : <path d="M6 6h18v3H6zM6 11h12v1.5H6zM42 6h12v3H42zM45 11h9v1.5h-9z" style={header === "band" ? { fill: "var(--color-sheet)" } : brand} />}
      {header !== "band" && <rect x="6" y="18" width="48" height="0.8" style={brand} />}
      {rows.map((y) => <path key={y} d={`M6 ${y}h48`} className="stroke-edge" strokeWidth="0.9" />)}
      {table === "grid" && <path d={`M6 26h48v${rows.at(-1)! - 26}H6zM26 26v${rows.at(-1)! - 26}M40 26v${rows.at(-1)! - 26}`} fill="none" className="stroke-edge" strokeWidth="0.9" />}
      <rect x="36" y="67" width="18" height="3" style={brand} />
    </svg>
  );
}

export function TemplatePicker({ templates, value, unlocked, keep, color, onChange }: {
  templates: TemplateOption[]; value: string;
  /** Premium templates are open to this account. */
  unlocked: boolean;
  /** The saved template stays selectable after Premium ends. */
  keep: string;
  color?: string; onChange: (key: string) => void;
}) {
  return (
    <fieldset>
      <legend className="sr-only">Template</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {templates.map((option) => {
          const premium = option.tier === "PREMIUM";
          const locked = premium && !unlocked && option.key !== keep;
          return (
            <label key={option.key} className={`flex items-center gap-4 rounded-leaf border-[1.5px] border-rule bg-sheet p-3 transition-colors has-checked:border-ink has-checked:bg-canary-pale has-focus-visible:outline-2 has-focus-visible:outline-focus ${locked ? "cursor-not-allowed" : "hover:border-ink"}`}>
              <input type="radio" name="template" value={option.key} checked={value === option.key} disabled={locked} onChange={() => onChange(option.key)} className="sr-only" />
              <Thumb templateKey={option.key} color={premium && unlocked ? color : undefined} />
              <span className="min-w-0"><span className="flex flex-wrap items-center gap-2 font-semibold text-ink">{option.name}{premium && <Tag tone={locked ? "neutral" : "warn"}>Premium</Tag>}</span><span className="block text-sm">{option.description}</span></span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
