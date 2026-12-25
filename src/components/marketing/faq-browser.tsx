"use client";

import { useDeferredValue, useState } from "react";
import { TextField } from "@/components/ui/field";
import type { Question } from "@/config/faq";
import { Questions } from "./sections";

/** Every question on one page, by subject, with a search that looks in the answers too. */
export function FaqBrowser({ groups }: { groups: { heading: string; questions: Question[] }[] }) {
  const [typed, setTyped] = useState("");
  const words = useDeferredValue(typed).toLowerCase().split(/\s+/).filter(Boolean);
  const found = groups.map((group) => ({ ...group, questions: group.questions.filter(({ q, a }) => words.every((word) => `${q} ${a}`.toLowerCase().includes(word))) })).filter((group) => group.questions.length > 0);
  const total = found.reduce((sum, group) => sum + group.questions.length, 0);
  const anchor = (heading: string) => heading.toLowerCase().replaceAll(" ", "-");
  return (
    <div className="grid gap-10 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-16">
      <div className="lg:sticky lg:top-24 lg:self-start">
        <TextField label="Search the questions" type="search" value={typed} maxLength={60} placeholder="IGST, cancel, copies" onChange={(event) => setTyped(event.target.value)} />
        <p role="status" className="mt-2 text-sm text-muted">{words.length > 0 && (total === 0 ? "Nothing matches." : `${total} ${total === 1 ? "answer" : "answers"}`)}</p>
        <nav aria-label="Subjects" className="mt-6 hidden lg:block">
          <ul className="border-l border-rule">{found.map(({ heading }) => <li key={heading}><a href={`#${anchor(heading)}`} className="block border-l-2 border-transparent py-2 pl-4 font-semibold text-body hover:border-ink hover:text-ink">{heading}</a></li>)}</ul>
        </nav>
      </div>
      <div className="grid content-start gap-14">
        {found.map((group) => <section key={group.heading} id={anchor(group.heading)}><h2 className="title mb-4">{group.heading}</h2><Questions questions={group.questions} /></section>)}
        {total === 0 && <p className="text-lead">No answer has those words. Try fewer of them, or write to us.</p>}
      </div>
    </div>
  );
}
