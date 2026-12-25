"use client";

import { useState } from "react";
import { DocumentSheet } from "@/components/invoice/document-sheet";
import { DEFAULT_BRAND_COLOR, PREMIUM_TEMPLATE_KEYS } from "@/modules/documents/templates";
import type { DocumentView } from "@/modules/documents/view";

const TEMPLATES = [
  ["classic", "Classic", "Plain rules, room to breathe."], ["compact", "Compact", "Tighter rows, for long lists of items."],
  ["letterhead", "Letterhead", "Your name centred, like printed stationery."], ["band", "Band", "Your colour across the top."], ["ledger", "Ledger", "A full grid, column by column."],
] as const;
const COLOURS = [["#a92f52", "Rose"], ["#1f5f4a", "Green"], ["#2f4b9b", "Blue"], [DEFAULT_BRAND_COLOR, "Ink"]] as const;

/** One bill, five layouts. The Premium ones also take a brand colour. */
export function TemplateGallery({ view }: { view: DocumentView }) {
  const [key, setKey] = useState<string>("band");
  const [colour, setColour] = useState<string>(COLOURS[0][0]);
  const premium = PREMIUM_TEMPLATE_KEYS.includes(key);
  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
      <div className="lg:sticky lg:top-24">
        <fieldset>
          <legend className="sr-only">Template</legend>
          <div className="border-t border-ink">
            {TEMPLATES.map(([value, name, line]) => (
              <label key={value} className="flex items-center gap-4 border-b border-rule px-3 py-3.5 transition-colors hover:bg-leaf has-checked:bg-canary has-focus-visible:outline-2 has-focus-visible:outline-focus">
                <input type="radio" name="gallery-template" value={value} checked={key === value} onChange={() => setKey(value)} className="size-4 accent-ink" />
                <span className="min-w-0 flex-1"><span className="block font-semibold text-ink">{name}</span><span className="block text-sm">{line}</span></span>
                <span className="text-sm font-semibold text-ink">{PREMIUM_TEMPLATE_KEYS.includes(value) ? "Premium" : "Free"}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset disabled={!premium} className="mt-6 disabled:opacity-50">
          <legend className="mb-2 text-sm font-semibold text-ink">Brand colour, with Premium</legend>
          <div className="flex gap-3">
            {COLOURS.map(([value, name]) => (
              <label key={value} className="grid size-11 place-items-center rounded-control border-2 border-transparent has-checked:border-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
                <input type="radio" name="gallery-colour" value={value} checked={colour === value} onChange={() => setColour(value)} className="sr-only" />
                <span className="sr-only">{name}</span><span aria-hidden="true" className="size-8 rounded-[5px]" style={{ background: value }} />
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <div key={key} className="arrive mx-auto w-full max-w-[38rem]"><DocumentSheet view={view} templateKey={key} watermark={!premium} brandColor={premium ? colour : undefined} /></div>
    </div>
  );
}
