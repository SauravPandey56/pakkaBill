"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Notice } from "@/components/ui/feedback";
import { CodeInput, PasswordField, TextField } from "@/components/ui/field";
import { Icon } from "@/components/ui/icons";
import { FREE_INVOICE_LIMIT } from "@/config/plans";
import { useSubmit } from "@/hooks/use-submit";
import { SubmitButton } from "@/components/ui/when-ready";
import { api, messageOf } from "@/lib/api-client";

interface AuthProps { next: string; google: boolean }

const values = (form: HTMLFormElement) => Object.fromEntries(new FormData(form)) as Record<string, string>;
const withNext = (path: string, next: string) => (next === "/dashboard" ? path : `${path}?next=${encodeURIComponent(next)}`);

/** Loads a new page, so that no script from this one, such as analytics, is still running in the admin area. Stays busy until it is there. */
const enter = (next: string) => { location.replace(next); return new Promise<never>(() => {}); };

function GoogleButton({ next }: { next: string }) {
  return (
    <>
      {/* A plain link: this is a redirect to Google, not an app page. */}
      <a href={`/api/auth/google?next=${encodeURIComponent(next)}`} className={`${buttonClass({ variant: "quiet", size: "lg" })} w-full`}>
        <svg viewBox="0 0 18 18" className="size-5" aria-hidden="true">
          <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z" />
          <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z" />
          <path fill="#FBBC05" d="M3.97 10.71a5.41 5.41 0 0 1 0-3.42V4.96H.96a9 9 0 0 0 0 8.08l3.01-2.33Z" />
          <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.58A9 9 0 0 0 .96 4.96l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z" />
        </svg>
        Continue with Google
      </a>
      <p className="my-5 flex items-center gap-3 text-sm text-muted before:h-px before:flex-1 before:bg-rule after:h-px after:flex-1 after:bg-rule">or use your email</p>
    </>
  );
}

/**
 * The form is a leaf from the book. The stub that stays behind when it is torn
 * off says where this leads: the steps, or what is waiting on the other side.
 */
function Leaf({ stub, children }: { stub: ReactNode; children: ReactNode }) {
  return (
    <div className="relative w-full max-w-md md:max-w-4xl">
      <div aria-hidden="true" className="absolute inset-0 translate-x-2 translate-y-2.5 rounded-leaf bg-pink shadow-sheet" />
      <div className="relative grid rounded-leaf bg-sheet shadow-sheet md:grid-cols-[minmax(0,4fr)_minmax(0,7fr)]">
        <div className="border-b-2 border-dashed border-edge p-5 text-sm sm:px-8 md:flex md:flex-col md:justify-between md:gap-10 md:border-b-0 md:border-r-2 md:py-10">
          {stub}
          <p className="text-[2.5rem] font-extrabold leading-[0.95] text-ink [font-stretch:78%] max-md:hidden">Every bill, pakka.</p>
        </div>
        <div className="p-5 sm:p-8 md:p-10">{children}</div>
      </div>
    </div>
  );
}

function Steps({ steps, at }: { steps: string[]; at: number }) {
  return (
    <ol className="flex gap-x-6 gap-y-4 max-md:flex-wrap md:flex-col">
      {steps.map((step, i) => (
        <li key={step} aria-current={i === at ? "step" : undefined} className="flex items-center gap-2.5 text-body aria-[current]:font-semibold aria-[current]:text-ink">
          <span aria-hidden="true" className={`num grid size-7 shrink-0 place-items-center rounded-full border-[1.5px] text-sm font-semibold ${i < at ? "border-ink bg-ink text-paper" : i === at ? "border-ink bg-canary text-ink" : "border-edge"}`}>{i < at ? <Icon name="check" className="size-4" /> : i + 1}</span>
          {step}{i < at && <span className="sr-only"> done</span>}
        </li>
      ))}
    </ol>
  );
}

/** Someone who came here from a tool needs to know their work is not lost. */
const DraftKept = () => <p className="rounded-leaf bg-canary-pale p-3.5 text-ink"><strong>Your draft is safe.</strong> It is kept in this browser and opens in the editor next.</p>;
const fromDraft = (next: string) => next.includes("from=draft");
const Points = ({ points, className = "" }: { points: string[]; className?: string }) => (
  <ul className={`grid gap-2.5 ${className}`}>{points.map((point) => <li key={point} className="flex gap-2"><Icon name="check" className="mt-px size-5 text-ink" />{point}</li>)}</ul>
);

const Heading = ({ title, children }: { title: string; children?: ReactNode }) => (
  <div className="mb-7"><h1 className="font-extrabold leading-none [font-stretch:80%] text-[clamp(2.25rem,2vw+1.5rem,3rem)]">{title}</h1>{children && <p className="mt-3">{children}</p>}</div>
);

export function LoginForm({ next, google, notice }: AuthProps & { notice?: string }) {
  const { busy, error, fields, submit } = useSubmit();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void submit(form, async () => { await api("POST", "/api/auth/login", values(form)); await enter(next); });
  }
  return (
    <Leaf stub={<div className="grid gap-6">{fromDraft(next) ? <DraftKept /> : <Points points={["Your invoices, customers and PDFs are where you left them.", "You stay logged in on this device for 30 days."]} />}</div>}>
      <Heading title="Log in" />
      {google && <GoogleButton next={next} />}
      <form method="post" onSubmit={onSubmit} noValidate className="grid gap-5">
        {(error ?? notice) && <Notice tone="error">{error ?? notice}</Notice>}
        <TextField label="Email address" name="email" type="email" autoComplete="email" error={fields.email} />
        <PasswordField label="Password" name="password" autoComplete="current-password" error={fields.password} />
        <SubmitButton size="lg" busy={busy}>Log in</SubmitButton>
      </form>
      <div className="mt-6 flex flex-wrap justify-between gap-3 text-sm">
        <Link href="/forgot-password" className="prose-link">Forgot your password?</Link>
        <p>New here? <Link href={withNext("/register", next)} className="prose-link">Create an account</Link></p>
      </div>
    </Leaf>
  );
}

/** Shown only at the secret address, which it reads from the address bar. The server decides on the username and password. */
export function AdminLoginForm() {
  const { busy, error, fields, submit } = useSubmit();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const base = location.pathname.replace(/\/login\/?$/, "");
    void submit(form, async () => { await api("POST", "/api/auth/admin", { ...values(form), key: base.split("/")[2] }); await enter(base); });
  }
  return (
    <Leaf stub={<Points points={["Use your admin username. Email and Google do not work here.", "You stay logged in for 12 hours.", "A lost password can only be replaced on the server."]} />}>
      <Heading title="Admin login" />
      <form method="post" onSubmit={onSubmit} noValidate className="grid gap-5">
        {error && <Notice tone="error">{error}</Notice>}
        <TextField label="Username" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={32} error={fields.username} />
        <PasswordField label="Password" name="password" autoComplete="current-password" error={fields.password} />
        <SubmitButton size="lg" busy={busy}>Log in</SubmitButton>
      </form>
    </Leaf>
  );
}

const RESEND_SECONDS = 60;

/** The six-digit code, with paste, SMS-style autofill and a resend timer. */
function CodeField({ purpose, error }: { purpose: "REGISTER" | "RESET_PASSWORD"; error?: string }) {
  const [wait, setWait] = useState(RESEND_SECONDS);
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);
  async function resend() {
    setWait(RESEND_SECONDS);
    try {
      await api("POST", "/api/auth/resend", { purpose });
      setStatus("A new code is on its way. The old one no longer works.");
    } catch (cause) {
      setStatus(messageOf(cause));
    }
  }
  return (
    <div>
      <CodeInput label="6-digit code" name="code" maxLength={6} autoFocus error={error} hint="It works for 5 minutes. Look in spam if you cannot see it." />
      <div className="mt-2 flex flex-wrap items-center gap-x-3 text-sm">
        <button type="button" disabled={wait > 0} onClick={() => void resend()} className="min-h-9 font-semibold text-rose underline underline-offset-4 disabled:text-muted disabled:no-underline">
          {wait > 0 ? `Send another code in ${wait}s` : "Send another code"}
        </button>
        <span role="status">{status}</span>
      </div>
    </div>
  );
}

export function RegisterForm({ next, google }: AuthProps) {
  const { busy, error, fields, submit } = useSubmit();
  const [email, setEmail] = useState<string | null>(null);

  function onDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void submit(form, async () => { await api("POST", "/api/auth/register", values(form)); setEmail(values(form).email!); });
  }
  function onCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void submit(form, async () => { await api("POST", "/api/auth/verify", values(form)); await enter(next); });
  }

  const stub = (
    <div className="grid gap-7">
      <Steps steps={["Your details", "Code from your email"]} at={email ? 1 : 0} />
      {fromDraft(next) ? <DraftKept /> : <Points className="max-md:hidden" points={[`${FREE_INVOICE_LIMIT} GST invoices a month, free.`, "No card needed.", "The free tools work without an account."]} />}
    </div>
  );

  if (email) {
    return (
      <Leaf stub={stub}>
        <Heading title="Check your email">We sent a code to <strong className="text-ink">{email}</strong>.</Heading>
        <form method="post" onSubmit={onCode} noValidate className="grid gap-5">
          {error && <Notice tone="error">{error}</Notice>}
          <CodeField purpose="REGISTER" error={fields.code} />
          <SubmitButton size="lg" busy={busy}>Confirm and continue</SubmitButton>
          <Button variant="plain" onClick={() => setEmail(null)}>Use a different email</Button>
        </form>
      </Leaf>
    );
  }
  return (
    <Leaf stub={stub}>
      <Heading title="Create your account">Free, with no card.</Heading>
      {google && <GoogleButton next={next} />}
      <form method="post" onSubmit={onDetails} noValidate className="grid gap-5">
        {error && <Notice tone="error">{error}</Notice>}
        <TextField label="Your name" name="name" autoComplete="name" maxLength={80} error={fields.name} />
        <TextField label="Email address" name="email" type="email" autoComplete="email" error={fields.email} />
        <PasswordField label="Password" name="password" autoComplete="new-password" error={fields.password} hint="At least 10 characters. A short sentence works well." />
        <SubmitButton size="lg" busy={busy}>Send me a code</SubmitButton>
        <p className="text-xs text-muted">By continuing you agree to the <Link href="/terms" className="prose-link">terms</Link> and <Link href="/privacy" className="prose-link">privacy policy</Link>.</p>
      </form>
      <p className="mt-6 text-sm">Have an account? <Link href={withNext("/login", next)} className="prose-link">Log in</Link></p>
    </Leaf>
  );
}

export function ForgotForm() {
  const { busy, error, fields, submit } = useSubmit();
  const [email, setEmail] = useState<string | null>(null);

  function onEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void submit(form, async () => { await api("POST", "/api/auth/forgot", values(form)); setEmail(values(form).email!); });
  }
  function onReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void submit(form, async () => { await api("POST", "/api/auth/reset", values(form)); await enter("/dashboard"); });
  }

  const stub = (
    <div className="grid gap-7">
      <Steps steps={["Your email", "Code and new password"]} at={email ? 1 : 0} />
      <p className="max-md:hidden">Your invoices do not change. Every other device is logged out once the new password is set.</p>
    </div>
  );

  if (email) {
    return (
      <Leaf stub={stub}>
        <Heading title="Set a new password">If <strong className="text-ink">{email}</strong> has an account, a code is on its way.</Heading>
        <form method="post" onSubmit={onReset} noValidate className="grid gap-5">
          {error && <Notice tone="error">{error}</Notice>}
          <CodeField purpose="RESET_PASSWORD" error={fields.code} />
          <PasswordField label="New password" name="password" autoComplete="new-password" error={fields.password} hint="At least 10 characters." />
          <SubmitButton size="lg" busy={busy}>Save and log in</SubmitButton>
          <Button variant="plain" onClick={() => setEmail(null)}>Use a different email</Button>
        </form>
      </Leaf>
    );
  }
  return (
    <Leaf stub={stub}>
      <Heading title="Forgot your password?">We will email you a code to set a new one.</Heading>
      <form method="post" onSubmit={onEmail} noValidate className="grid gap-5">
        {error && <Notice tone="error">{error}</Notice>}
        <TextField label="Email address" name="email" type="email" autoComplete="email" error={fields.email} />
        <SubmitButton size="lg" busy={busy}>Send me a code</SubmitButton>
      </form>
      <p className="mt-6 text-sm"><Link href="/login" className="prose-link">Back to log in</Link></p>
    </Leaf>
  );
}
