"use client";

import { useState, type FormEvent } from "react";
import { Notice } from "@/components/ui/feedback";
import { TextAreaField, TextField } from "@/components/ui/field";
import { useSubmit } from "@/hooks/use-submit";
import { SubmitButton } from "@/components/ui/when-ready";
import { api } from "@/lib/api-client";

export function ContactForm() {
  const { busy, error, fields, submit } = useSubmit();
  const [sent, setSent] = useState(false);
  if (sent) return <Notice tone="success">Your message is sent. We will reply to the address you gave.</Notice>;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void submit(form, async () => {
      await api("POST", "/api/contact", Object.fromEntries(new FormData(form)));
      setSent(true);
    });
  }
  return (
    <form method="post" onSubmit={onSubmit} noValidate className="grid gap-5">
      {error && <Notice tone="error">{error}</Notice>}
      <TextField label="Your name" name="name" autoComplete="name" maxLength={80} error={fields.name} />
      <TextField label="Email address" name="email" type="email" autoComplete="email" error={fields.email} />
      <TextAreaField label="Message" name="message" rows={7} maxLength={3000} error={fields.message} hint="Leave out passwords, card numbers and bank details." />
      <SubmitButton size="lg" busy={busy} className="justify-self-start">Send message</SubmitButton>
    </form>
  );
}
