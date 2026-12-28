import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Transporter } from "nodemailer";
import { brand } from "@/config/brand";
import { FREE_INVOICE_LIMIT } from "@/config/plans";
import { formatInstant } from "@/lib/dates";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { formatINR } from "@/lib/money";
import { hasEmail } from "@/modules/auth/admin-username";

interface Mail { to: string; subject: string; text: string; html: string; replyTo?: string }

let transporter: Transporter | undefined;

async function smtp(): Promise<Transporter> {
  if (transporter) return transporter;
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD } = env();
  if (!SMTP_HOST) throw new Error("SMTP_HOST is not set");
  const { createTransport } = await import("nodemailer");
  return (transporter ??= createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,
    requireTLS: SMTP_PORT !== 465 && !["localhost", "127.0.0.1"].includes(SMTP_HOST),
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASSWORD } : undefined,
    connectionTimeout: 10_000,
    socketTimeout: 15_000,
  }));
}

async function sendViaResend(message: Mail & { from: string }): Promise<void> {
  const { RESEND_API_KEY } = env();
  if (!RESEND_API_KEY) throw new Error("RESEND_API_KEY is not set");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: message.from,
      to: [message.to],
      subject: message.subject,
      text: message.text,
      html: message.html,
      ...(message.replyTo ? { reply_to: message.replyTo } : {}),
    }),
  });
  if (!response.ok) {
    // Do not log the request body (it can hold a one-time code) or the API key.
    throw new Error(`Resend responded with HTTP ${response.status}`);
  }
}

export async function sendMail(mail: Mail): Promise<void> {
  if (!hasEmail(mail.to)) return;
  const transport = env().MAIL_TRANSPORT;
  const message = { from: env().MAIL_FROM, ...mail };
  try {
    if (transport === "file") {
      // Local development: read the message in .dev-mail instead of a real inbox.
      const [{ mkdir, writeFile }, path] = await Promise.all([import("node:fs/promises"), import("node:path")]);
      const directory = path.join(process.cwd(), ".dev-mail");
      await mkdir(directory, { recursive: true });
      await writeFile(path.join(directory, `${Date.now()}-${mail.to.replace(/[^\w.@-]/g, "_")}.json`), JSON.stringify(message, null, 2));
      return;
    }
    if (transport === "resend") {
      await sendViaResend(message);
      return;
    }
    await (await smtp()).sendMail(message);
  } catch (error) {
    // The message body can hold a one-time code, so only the reason is logged.
    console.error("Email delivery failed", error instanceof Error ? error.message : "unknown error");
    throw new AppError(502, "MAIL_FAILED", "We could not send the email just now. Try again in a minute.");
  }
}

/**
 * Sends without making the caller wait, so response time does not reveal whether an account exists.
 * In Cloudflare Workers, registers the promise with ctx.waitUntil so it completes after the response.
 */
export const sendInBackground = (mail: Mail): void => {
  const task = sendMail(mail).catch(() => {});
  try {
    const { ctx } = getCloudflareContext();
    if (ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil(task);
    }
  } catch {
    // Outside Cloudflare Workers request context.
  }
};

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** One plain layout for every message. All values are escaped here. */
function compose(to: string, subject: string, paragraphs: string[], code?: string): Mail {
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#f5f4f1;font-family:Arial,sans-serif;color:#1f2433">
<div style="max-width:480px;margin:0 auto;padding:32px 24px">
<p style="font-size:18px;font-weight:bold;margin:0 0 24px">${escapeHtml(brand.name)}</p>
${code ? `<p style="font-size:34px;font-weight:bold;letter-spacing:6px;margin:0 0 24px;padding:16px;background:#f7dd5b;text-align:center">${code}</p>` : ""}
${paragraphs.map((line) => `<p style="font-size:15px;line-height:1.5;margin:0 0 16px;white-space:pre-line">${escapeHtml(line)}</p>`).join("\n")}
</div></body></html>`;
  return { to, subject, text: [code, ...paragraphs].filter(Boolean).join("\n\n"), html };
}

export const registrationCodeMail = (to: string, code: string) =>
  compose(to, `${code} is your ${brand.name} code`, [
    "Enter this code to confirm your email address. It works for 5 minutes, in the browser where you signed up.",
    "If you did not sign up, ignore this email. No account is created without the code.",
  ], code);

export const accountExistsMail = (to: string) =>
  compose(to, `You already have a ${brand.name} account`, [
    "Someone, probably you, tried to sign up with this email address. You already have an account.",
    `Log in at ${env().APP_URL}/login, or reset your password at ${env().APP_URL}/forgot-password.`,
  ]);

export const resetCodeMail = (to: string, code: string) =>
  compose(to, `${code} is your ${brand.name} password reset code`, [
    "Enter this code to choose a new password. It works for 5 minutes, in the browser where you asked for it.",
    "If you did not ask for this, ignore this email. Your password has not changed.",
  ], code);

export const passwordChangedMail = (to: string) =>
  compose(to, `Your ${brand.name} password was changed`, [
    "Your password was just changed and other devices were signed out.",
    `If this was not you, reset it now at ${env().APP_URL}/forgot-password and write to ${env().SUPPORT_EMAIL ?? brand.supportEmail}.`,
  ]);

export const googleLinkedMail = (to: string) =>
  compose(to, `Google was connected to your ${brand.name} account`, [
    "A Google account was just connected, so it can now be used to log in to your account.",
    `If this was not you, log in at ${env().APP_URL}/login, open Settings, disconnect Google and change your password.`,
  ]);

export function refundMail(to: string, refund: { paymentId: string; amountPaise: number; refundedPaise: number; premiumEnded: boolean; paidUntil: Date | null }): Mail {
  const [back, paid] = [formatINR(BigInt(refund.refundedPaise)), formatINR(BigInt(refund.amountPaise))];
  const full = refund.refundedPaise === refund.amountPaise;
  const about = `Razorpay payment ID: ${refund.paymentId}. If you did not expect this, write to ${env().SUPPORT_EMAIL ?? brand.supportEmail}.`;
  if (full && refund.premiumEnded) {
    return compose(to, `Your ${brand.name} payment was refunded and Premium has ended`, [
      `Your payment of ${paid} has been refunded in full. Your bank may take a few more days to show it.`,
      "Premium ended when the refund was confirmed, and it will not renew.",
      "Nothing in your account was deleted. Your invoices and customer details are all there, and PDFs you have already downloaded do not change.",
      `You are on Free now: new PDFs carry the watermark, and you can make ${FREE_INVOICE_LIMIT} invoices a month. Invoices you already made this month count towards that.`,
      about,
    ]);
  }
  return compose(to, full ? `Your ${brand.name} payment was refunded` : `Part of your ${brand.name} payment was refunded`, [
    `${full ? `Your payment of ${paid} has been refunded in full.` : `${back} of your ${paid} payment has been refunded.`} Your bank may take a few more days to show it.`,
    ...(refund.paidUntil ? [`Premium stays on. It is paid for until ${formatInstant(refund.paidUntil)}.`] : []),
    about,
  ]);
}

export const contactMail = (to: string, from: { name: string; email: string; message: string }): Mail => ({
  ...compose(to, `Contact form: ${from.name.replace(/[\r\n]+/g, " ")}`, [`From ${from.name} (${from.email})`, from.message]),
  replyTo: from.email,
});
