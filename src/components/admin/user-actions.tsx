"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-dialog";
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

/** Everything an admin can do to an account, in one place, each with what it does. */
export function UserActions({ id, name, email, role, status }: { id: string; name: string; email: string; role: "USER" | "ADMIN"; status: "ACTIVE" | "SUSPENDED" }) {
  const { busy, error, run } = useAdminTask(`/api/admin/users/${id}`);
  const dialog = useRef<HTMLDialogElement>(null);
  const send = (body: Record<string, string>) => { dialog.current?.close(); void run("PATCH", body); };
  return (
    <div className="text-right">
      <Button variant="quiet" size="sm" busy={busy} onClick={() => dialog.current?.showModal()}>Manage<span className="sr-only"> {email}</span></Button>
      {error && <p role="alert" className="mt-1 text-sm font-semibold text-error">{error}</p>}
      <dialog ref={dialog} aria-label={`Manage ${email}`} className="popover m-auto w-[min(30rem,calc(100%-2rem))] p-6 text-left text-body">
        <h2 className="title">{name}</h2>
        <p className="mb-5 break-words">{email}</p>
        <Choice about="Ends every session on every device."><ConfirmButton variant="quiet" size="sm" label="Sign out" title={`Sign out ${email}?`} confirmLabel="Sign out" body="They will have to log in again on every device." onConfirm={() => send({ action: "sign_out" })} /></Choice>
        <Choice about={role === "ADMIN" ? "Can open the admin pages." : "Has no admin access."}>{role === "ADMIN"
        ? <ConfirmButton variant="quiet" size="sm" label="Remove admin" title={`Remove admin access for ${email}?`} confirmLabel="Remove admin" body="They will keep their own account and lose the admin pages." onConfirm={() => send({ action: "set_role", role: "USER" })} />
        : <ConfirmButton variant="quiet" size="sm" label="Make admin" title={`Make ${email} an admin?`} confirmLabel="Make admin" body="Admins can see every account and payment, and suspend users." onConfirm={() => send({ action: "set_role", role: "ADMIN" })} />}</Choice>
        <Choice about={status === "ACTIVE" ? "Stops them logging in. Their invoices are kept." : "Suspended: cannot log in."}>{status === "ACTIVE"
        ? <ConfirmButton size="sm" label="Suspend" title={`Suspend ${email}?`} confirmLabel="Suspend account" body="They will be signed out and cannot log in. Their invoices are kept. An active subscription keeps renewing until it is cancelled." onConfirm={() => send({ action: "suspend" })} />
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
