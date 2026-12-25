"use client";

import { useEffect, useRef, useState } from "react";
import { fieldsOf, messageOf } from "@/lib/api-client";

/**
 * Runs a form's request: one at a time, with the server's message and field
 * errors on failure, and focus moved to the first field that needs attention.
 */
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const failed = useRef<HTMLElement | null>(null);
  // An effect, not a timer: it runs once React has marked the fields.
  useEffect(() => {
    failed.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    failed.current = null;
  }, [fields]);

  function showErrors(root: HTMLElement | null, message: string | null, next: Record<string, string>) {
    failed.current = root;
    setError(message);
    setFields(next);
  }

  async function submit(root: HTMLElement | null, action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await action();
    } catch (cause) {
      showErrors(root, messageOf(cause), fieldsOf(cause));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, fields, submit, showErrors };
}
