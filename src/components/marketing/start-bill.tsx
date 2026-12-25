"use client";

import type { FormEvent } from "react";
import { NumberField, TextField } from "@/components/ui/field";
import { SubmitButton, WhenReady } from "@/components/ui/when-ready";
import { FREE_INVOICE_LIMIT } from "@/config/plans";
import { openInEditor } from "@/lib/draft";
import { parseDecimal } from "@/lib/money";
import { BLANK_ITEM } from "@/modules/documents/blank";

/** The page ends on a blank bill. What is typed here is already in the editor after signing up. */
export function StartBill() {
  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name)).trim();
    const price = text("price");
    openInEditor({
      customer: { name: text("customer"), address: "", gstin: "", email: "", phone: "" },
      items: [{ ...BLANK_ITEM, name: text("item"), unitPrice: parseDecimal(price, 2) === null ? "" : price }],
    });
  }
  return (
    <form onSubmit={start} className="w-full max-w-lg rounded-leaf border-[1.5px] border-ink bg-sheet">
      <WhenReady>
        <div className="flex items-center justify-between border-b-2 border-dashed border-ink px-5 pb-2.5 pt-3.5 sm:px-7"><p className="font-bold text-ink">Tax invoice</p><p className="num text-sm text-muted">No. 1</p></div>
        <div className="grid gap-4 p-5 sm:grid-cols-[1fr_8rem] sm:p-7">
          <TextField label="Bill to" name="customer" maxLength={120} placeholder="Your customer" className="sm:col-span-2" />
          <TextField label="For" name="item" maxLength={120} placeholder="What you sold" />
          <NumberField label="Amount (₹)" name="price" maxLength={12} placeholder="0" />
          <SubmitButton size="lg" className="mt-1 sm:col-span-2">Make this bill</SubmitButton>
          <p className="text-sm text-muted sm:col-span-2">{FREE_INVOICE_LIMIT} a month, free. No card needed.</p>
        </div>
      </WhenReady>
    </form>
  );
}
