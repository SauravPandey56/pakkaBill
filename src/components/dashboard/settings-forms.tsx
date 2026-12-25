"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-dialog";
import { Notice } from "@/components/ui/feedback";
import { PasswordField, TextField } from "@/components/ui/field";
import { useSubmit } from "@/hooks/use-submit";
import { SubmitButton } from "@/components/ui/when-ready";
import { api, messageOf } from "@/lib/api-client";

export function NameForm({ name }: { name: string }) {
  const router = useRouter();
  const { busy, error, fields, submit } = useSubmit();
  const [saved, setSaved] = useState(false);
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setSaved(false);
    void submit(form, async () => { await api("PATCH", "/api/account", Object.fromEntries(new FormData(form))); setSaved(true); router.refresh(); });
  }
  return (
    <form method="post" onSubmit={onSubmit} noValidate className="grid justify-items-start gap-4">
      <div className="w-full"><TextField label="Your name" name="name" autoComplete="name" defaultValue={name} maxLength={80} error={fields.name ?? error ?? undefined} /></div>
      <div className="flex items-center gap-3"><SubmitButton variant="quiet" busy={busy}>Save name</SubmitButton><span role="status" className="text-sm">{saved && "Saved"}</span></div>
    </form>
  );
}

export function PasswordForm({ hasPassword }: { hasPassword: boolean }) {
  const router = useRouter();
  const { busy, error, fields, submit } = useSubmit();
  const [saved, setSaved] = useState(false);
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setSaved(false);
    void submit(form, async () => {
      await api("POST", "/api/account/password", Object.fromEntries(new FormData(form)));
      form.reset();
      setSaved(true);
      router.refresh();
    });
  }
  return (
    <form method="post" onSubmit={onSubmit} noValidate className="grid justify-items-start gap-4">
      {error && <Notice tone="error">{error}</Notice>}
      {saved && <Notice tone="success">Password saved. Your other devices are signed out.</Notice>}
      {hasPassword && <div className="w-full"><PasswordField label="Current password" name="currentPassword" autoComplete="current-password" error={fields.currentPassword} /></div>}
      <div className="w-full"><PasswordField label="New password" name="newPassword" autoComplete="new-password" error={fields.newPassword} hint="At least 10 characters." /></div>
      <SubmitButton variant="quiet" busy={busy}>{hasPassword ? "Change password" : "Add a password"}</SubmitButton>
    </form>
  );
}

/** Only offered with a password set. The server refuses to remove the last way in. */
export function DisconnectGoogle() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function disconnect() {
    setBusy(true);
    setError(null);
    try {
      await api("DELETE", "/api/account/google");
      router.refresh();
    } catch (cause) {
      setError(messageOf(cause));
      setBusy(false);
    }
  }
  return (
    <div className="grid justify-items-start gap-3">
      <ConfirmButton label="Disconnect Google" variant="quiet" busy={busy} title="Disconnect Google?" confirmLabel="Disconnect" body="You will log in with your email and password from now on." onConfirm={() => void disconnect()} />
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}

export function SignOutOthers() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function signOut() {
    setBusy(true);
    try {
      await api("DELETE", "/api/account/sessions");
      setMessage("Every other device is signed out.");
      router.refresh();
    } catch (cause) {
      setMessage(messageOf(cause));
    } finally {
      setBusy(false);
    }
  }
  return <div className="flex flex-wrap items-center gap-3"><Button variant="quiet" busy={busy} onClick={() => void signOut()}>Sign out other devices</Button><span role="status" className="text-sm">{message}</span></div>;
}
