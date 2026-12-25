"use client";

import { useEffect, useMemo, useState } from "react";
import type { z } from "zod";
import { fieldErrors } from "@/modules/documents/schema";

/**
 * Form state for a document. Errors stay hidden until the first attempt to
 * save, then update with every keystroke. Server errors clear on the next edit.
 * Either way the cursor goes to the first field that needs attention.
 */
export function useDraft<T extends object>(initial: T, schema: z.ZodType) {
  const [draft, setDraft] = useState(initial);
  const [attempted, setAttempted] = useState(false);
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [failures, setFailures] = useState(0);
  // An effect, not a timer: it runs once React has put the marks on the page.
  useEffect(() => { if (failures > 0) document.querySelector<HTMLElement>('main [aria-invalid="true"]')?.focus(); }, [failures]);
  const parsed = useMemo(() => schema.safeParse(draft), [schema, draft]);
  const problems = parsed.success ? {} : fieldErrors(parsed.error);

  return {
    draft,
    errors: { ...(attempted && problems), ...serverErrors } as Record<string, string>,
    valid: parsed.success,
    /** How many fields still need something, whether or not they are marked yet. */
    unfinished: Object.keys(problems).length,
    /** Turns on the messages and returns them, so the caller can stop or continue. */
    check: () => { setAttempted(true); setFailures((count) => count + 1); return problems; },
    setServerErrors: (fields: Record<string, string>) => { setServerErrors(fields); setFailures((count) => count + 1); },
    patch: (change: Partial<T>) => { setDraft((current) => ({ ...current, ...change })); setServerErrors({}); },
  };
}
