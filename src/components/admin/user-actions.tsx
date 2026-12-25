"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-dialog";
import { Notice } from "@/components/ui/feedback";
import { TextField } from "@/components/ui/field";
import { useSubmit } from "@/hooks/use-submit";
import { api, messageOf } from "@/lib/api-client";

function useAdminTask(path: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(method: "POST" | "PATCH", body?: unknown) {
    setBusy(true);
    setError(null);
    try {
      await api(method, path, body);
      router.refresh();
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

const Choice = ({ about, children }: { about: string; children: ReactNode }) => (
  <div className="flex items-center justify-between gap-4 border-t border-rule py-3"><p className="text-sm">{about}</p>{children}</div>
);

/** Asks for the username too: it is the only thing an admin logs in with. Stays open when the server refuses it. */
function MakeAdmin({ path, label, onDone }: { path: string; label: string; onDone: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { busy, error, fields, submit } = useSubmit();
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void submit(form, async () => {
      await api("PATCH", path, { action: "set_role", role: "ADMIN", username: new FormData(form).get("username") });
      dialog.current?.close();
      onDone();
    });
  }
  return (
    <>
      <Button variant="quiet" size="sm" onClick={() => dialog.current?.showModal()}>Make admin</Button>
      <dialog ref={dialog} aria-label={`Make ${label} an admin?`} className="popover m-auto w-[min(28rem,calc(100%-2rem))] whitespace-normal p-6 text-left text-body">
        <h2 className="title wrap-anywhere">Make {label} an admin?</h2>
        <p className="mt-2">Admins can see every account and payment, and suspend users. This one will log in at the admin address with a username and their current password, not with email or Google.</p>
        <form onSubmit={onSubmit} noValidate className="mt-5 grid gap-5">
          {error && <Notice tone="error">{error}</Notice>}
          <TextField label="Admin username" name="username" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={32} error={fields.username} hint="4 to 32 letters, digits, dots, hyphens or underscores, starting with a letter." />
          <p className="text-sm">If they have no password, or one under 14 characters, set it on the server with <code>npm run admin:password</code>.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="quiet" onClick={() => dialog.current?.close()}>Go back</Button>
            <Button type="submit" variant="quiet" busy={busy}>Make admin</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}

/** Everything an admin can do to an account, in one place, each with what it does. */
export function UserActions({ id, name, label, role, status }: { id: string; name: string; label: string; role: "USER" | "ADMIN"; status: "ACTIVE" | "SUSPENDED" }) {
  const path = `/api/admin/users/${id}`;
  const router = useRouter();
  const { busy, error, run } = useAdminTask(path);
  const dialog = useRef<HTMLDialogElement>(null);
  const send = (body: Record<string, string>) => { dialog.current?.close(); void run("PATCH", body); };
  return (
    <div className="text-right">
      <Button variant="quiet" size="sm" busy={busy} onClick={() => dialog.current?.showModal()}>Manage<span className="sr-only"> {label}</span></Button>
      {error && <p role="alert" className="mt-1 text-sm font-semibold text-error">{error}</p>}
      <dialog ref={dialog} aria-label={`Manage ${label}`} className="popover m-auto w-[min(30rem,calc(100%-2rem))] p-6 text-left text-body">
        <h2 className="title">{name}</h2>
        <p className="mb-5 break-words">{label}</p>
        <Choice about="Ends every session on every device."><ConfirmButton variant="quiet" size="sm" label="Sign out" title={`Sign out ${label}?`} confirmLabel="Sign out" body="They will have to log in again on every device." onConfirm={() => send({ action: "sign_out" })} /></Choice>
        <Choice about={role === "ADMIN" ? "Can open the admin pages." : "Has no admin access."}>{role === "ADMIN"
        ? <ConfirmButton variant="quiet" size="sm" label="Remove admin" title={`Remove admin access for ${label}?`} confirmLabel="Remove admin" body={label.includes("@") ? "They will keep their own account, log in with their email again and lose the admin pages." : "This account has no email address, so nobody can log in to it until it is made an admin again."} onConfirm={() => send({ action: "set_role", role: "USER" })} />
        : <MakeAdmin path={path} label={label} onDone={() => { dialog.current?.close(); router.refresh(); }} />}</Choice>
        <Choice about={status === "ACTIVE" ? "Stops them logging in. Their invoices are kept." : "Suspended: cannot log in."}>{status === "ACTIVE"
        ? <ConfirmButton size="sm" label="Suspend" title={`Suspend ${label}?`} confirmLabel="Suspend account" body="They will be signed out and cannot log in. Their invoices are kept. An active subscription keeps renewing until it is cancelled." onConfirm={() => send({ action: "suspend" })} />
        : <Button variant="quiet" size="sm" onClick={() => send({ action: "reactivate" })}>Reactivate</Button>}</Choice>
        <Button variant="plain" size="sm" className="mt-2 w-full" onClick={() => dialog.current?.close()}>Close</Button>
      </dialog>
    </div>
  );
}

export function SyncButton({ id }: { id: string }) {
  const { busy, error, run } = useAdminTask(`/api/admin/subscriptions/${id}/sync`);
  return <><Button variant="plain" size="sm" busy={busy} onClick={() => void run("POST")}>Sync</Button>{error && <p role="alert" className="text-sm font-semibold text-error">{error}</p>}</>;
}
