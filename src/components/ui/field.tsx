"use client";

import { useId, useState, type ComponentProps, type ReactNode } from "react";

interface FieldProps {
  label: string;
  hint?: string;
  error?: string;
  /** Hides the label visually, for grids that already have column heads. */
  bare?: boolean;
  className?: string;
}

interface ControlIds { id: string; "aria-invalid"?: true; "aria-describedby"?: string }

/** Label, control, hint and error, wired together for screen readers. */
export function Field({ label, hint, error, bare = false, className = "", children }: FieldProps & { children: (ids: ControlIds) => ReactNode }) {
  const id = useId();
  const describedBy = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") || undefined;
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className={bare ? "sr-only" : "mb-1 block text-sm font-semibold text-ink"}>{label}</label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy })}
      {error && <p id={`${id}-error`} className="mt-1 text-xs font-semibold text-error">{error}</p>}
      {hint && <p id={`${id}-hint`} className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

const split = <T extends FieldProps>({ label, hint, error, bare, className, ...rest }: T) => ({ field: { label, hint, error, bare, className }, rest });

/** One wide box for a code from an email. A single field, so paste, autofill and screen readers all work as usual. */
export function CodeInput(props: FieldProps & Omit<ComponentProps<"input">, "className" | "type">) {
  const { field, rest } = split(props);
  return <Field {...field}>{(ids) => <input type="text" inputMode="numeric" autoComplete="one-time-code" className="control control-lg num pl-5 tracking-[0.5em]" {...rest} {...ids} />}</Field>;
}

export function TextField(props: FieldProps & Omit<ComponentProps<"input">, "className">) {
  const { field, rest } = split(props);
  return <Field {...field}>{(ids) => <input type="text" className="control" {...rest} {...ids} />}</Field>;
}

/** Decimal text input. Kept as text so the exact digits typed reach the calculator. */
export function NumberField({ large = false, ...props }: { large?: boolean } & FieldProps & Omit<ComponentProps<"input">, "className" | "type">) {
  const { field, rest } = split(props);
  return <Field {...field}>{(ids) => <input type="text" inputMode="decimal" autoComplete="off" className={`control num ${large ? "control-lg" : ""}`} {...rest} {...ids} />}</Field>;
}

/** The figure a tool starts from, set large beside its rupee sign. */
export function MoneyField(props: FieldProps & Omit<ComponentProps<"input">, "className" | "type">) {
  const { field, rest } = split(props);
  return (
    <Field {...field}>
      {(ids) => (
        <div className="relative">
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center pt-1 text-title font-bold text-ink">₹</span>
          <input type="text" inputMode="decimal" autoComplete="off" className="control control-lg num pl-9" {...rest} {...ids} />
        </div>
      )}
    </Field>
  );
}

export function TextAreaField(props: FieldProps & Omit<ComponentProps<"textarea">, "className">) {
  const { field, rest } = split(props);
  return <Field {...field}>{(ids) => <textarea rows={3} className="control" {...rest} {...ids} />}</Field>;
}

export function SelectField(props: FieldProps & Omit<ComponentProps<"select">, "className">) {
  const { field, rest } = split(props);
  return <Field {...field}>{(ids) => <select className="control" {...rest} {...ids} />}</Field>;
}

export function PasswordField(props: FieldProps & Omit<ComponentProps<"input">, "className" | "type">) {
  const [shown, setShown] = useState(false);
  const { field, rest } = split(props);
  return (
    <Field {...field}>
      {(ids) => (
        <div className="relative">
          <input type={shown ? "text" : "password"} className="control pr-16" {...rest} {...ids} />
          <button type="button" aria-pressed={shown} onClick={() => setShown(!shown)}
            className="absolute inset-y-0 right-0 min-w-14 rounded-control px-3 text-sm font-semibold text-ink hover:underline">
            {shown ? "Hide" : "Show"}<span className="sr-only"> password</span>
          </button>
        </div>
      )}
    </Field>
  );
}

export function CheckboxField({ label, hint, ...rest }: { label: string; hint?: string } & Omit<ComponentProps<"input">, "className" | "type">) {
  const id = useId();
  return (
    <div className="flex items-start gap-2.5">
      <input id={id} type="checkbox" aria-describedby={hint ? `${id}-hint` : undefined} className="mt-0.5 size-5 shrink-0 accent-ink" {...rest} />
      <div>
        <label htmlFor={id} className="text-sm font-semibold text-ink">{label}</label>
        {hint && <p id={`${id}-hint`} className="text-xs text-muted">{hint}</p>}
      </div>
    </div>
  );
}

/** A small set of choices as one row of radio buttons. */
export function Segmented<Value extends string>({ legend, name, value, options, onChange, hideLegend = false, stack = false }: {
  legend: string; name: string; value: Value; options: readonly { value: Value; label: string }[]; onChange: (value: Value) => void; hideLegend?: boolean;
  /** One option per line on phones, for labels too long to share a row. */
  stack?: boolean;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className={hideLegend ? "sr-only" : "mb-1 text-sm font-semibold text-ink"}>{legend}</legend>
      <div className={`inline-flex max-w-full flex-wrap rounded-control border border-edge bg-sheet p-0.5 ${stack ? "max-sm:grid max-sm:w-full" : ""}`}>
        {options.map((option) => (
          <label key={option.value} className="flex min-h-10 items-center rounded-[4px] px-3.5 pt-0.5 text-sm font-semibold text-ink has-checked:bg-ink has-checked:text-paper has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
            <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} className="sr-only" />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Radio buttons as separate boxes, for longer sets. An empty value leaves every box open. */
export function Chips<Value extends string>({ legend, name, value, options, hint, onChange }: {
  legend: string; name: string; value: Value | ""; options: readonly { value: Value; label: string }[]; hint?: string; onChange: (value: Value) => void;
}) {
  const id = useId();
  return (
    <fieldset className="min-w-0" aria-describedby={hint ? id : undefined}>
      <legend className="mb-1 text-sm font-semibold text-ink">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option.value} className="chip">
            <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} className="sr-only" />
            {option.label}
          </label>
        ))}
      </div>
      {hint && <p id={id} className="mt-1.5 text-xs text-muted">{hint}</p>}
    </fieldset>
  );
}
