"use client";

import { useRef, type ReactNode } from "react";
import { Button, type ButtonStyle } from "./button";

/** A button that asks before it acts. The native dialog handles focus, Escape and the backdrop. */
export function ConfirmButton({ label, title, body, confirmLabel, onConfirm, busy, variant = "danger", size }: {
  label: ReactNode; title: string; body: string; confirmLabel: string; onConfirm: () => void; busy?: boolean;
} & ButtonStyle) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <Button variant={variant} size={size} busy={busy} onClick={() => dialog.current?.showModal()}>{label}</Button>
      <dialog ref={dialog} aria-label={title} className="popover m-auto w-[min(28rem,calc(100%-2rem))] p-6 text-left text-body">
        <h2 className="title">{title}</h2>
        <p className="mt-2 whitespace-normal">{body}</p>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <Button variant="quiet" onClick={() => dialog.current?.close()}>Go back</Button>
          <Button variant={variant} onClick={() => { dialog.current?.close(); onConfirm(); }}>{confirmLabel}</Button>
        </div>
      </dialog>
    </>
  );
}
