export const outbox: { to: string; subject: string; text: string; html: string; replyTo?: string }[] = [];
/** What the app's mail library calls. A test can replace sendMail with a slow or broken one. */
export const mailer = { sendMail: async (message: (typeof outbox)[number]) => void outbox.push(message) };

/** The six-digit code in the latest message to an address. */
export function latestCode(to: string): string {
  const message = outbox.findLast((mail) => mail.to === to);
  const code = message && /\b(\d{6})\b/.exec(message.text)?.[1];
  if (!code) throw new Error(`No code was emailed to ${to}`);
  return code;
}
