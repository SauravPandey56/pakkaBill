"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmButton } from "@/components/ui/confirm-dialog";
import { Notice } from "@/components/ui/feedback";
import { brand } from "@/config/brand";
import { PREMIUM_PRICE_LABEL } from "@/config/plans";
import { api, ApiError, messageOf } from "@/lib/api-client";
import { track } from "@/modules/analytics/events";

interface CheckoutResult { razorpay_payment_id: string; razorpay_subscription_id: string; razorpay_signature: string }
interface RazorpayWindow {
  Razorpay?: new (options: Record<string, unknown>) => { open(): void; on(event: "payment.failed", handler: () => void): void };
}

const CHECKOUT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

/** Loaded only when someone decides to pay. */
function loadCheckout(): Promise<void> {
  if ((window as RazorpayWindow).Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = Object.assign(document.createElement("script"), { src: CHECKOUT_SRC, async: true });
    script.onload = () => resolve();
    script.onerror = () => { script.remove(); reject(new ApiError(0, "CHECKOUT", "The payment window could not load. Check your connection or ad blocker and try again.")); };
    document.head.appendChild(script);
  });
}

type Message = { tone: "error" | "success" | "info"; text: string } | null;
const CONFIRMING = "Your bank is still confirming the payment. Premium turns on by itself once it does. You can also check again here in a minute.";

function useBillingTask() {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<Message>(null);
  async function run(name: string, action: () => Promise<Message>) {
    setBusy(name);
    setMessage(null);
    try {
      setMessage(await action());
      router.refresh();
    } catch (cause) {
      setMessage({ tone: "error", text: messageOf(cause) });
    } finally {
      setBusy(null);
    }
  }
  return { busy, message, run };
}

export function SubscribeButton({ available }: { available: boolean }) {
  const { busy, message, run } = useBillingTask();

  const pay = () => run("pay", async () => {
    const [order] = await Promise.all([
      api<{ keyId: string; subscriptionId: string; email: string; name: string }>("POST", "/api/billing/subscribe"), loadCheckout(),
    ]);
    track("checkout_started");
    const result = await new Promise<CheckoutResult | null>((resolve) => {
      const Razorpay = (window as RazorpayWindow).Razorpay!;
      new Razorpay({
        key: order.keyId, subscription_id: order.subscriptionId, name: brand.name, description: `Premium, ${PREMIUM_PRICE_LABEL} a month`,
        prefill: { name: order.name, email: order.email }, theme: { color: "#1c2136" },
        handler: (response: CheckoutResult) => resolve(response),
        modal: { ondismiss: () => resolve(null) },
      }).open();
    });
    if (!result) return { tone: "info", text: "You closed the payment window. If you did pay, use “Check payment status”." };
    // The server checks the signature and reads the payment back from Razorpay. Nothing is unlocked here.
    const { active } = await api<{ active: boolean }>("POST", "/api/billing/confirm", { razorpay_payment_id: result.razorpay_payment_id, razorpay_signature: result.razorpay_signature });
    if (!active) return { tone: "info", text: CONFIRMING };
    track("subscription_started");
    return { tone: "success", text: "Premium is on. Your next PDF has no watermark." };
  });

  return (
    <div className="grid justify-items-start gap-3">
      <Button size="lg" busy={busy !== null} disabled={!available} onClick={() => void pay()}>Get Premium for {PREMIUM_PRICE_LABEL} a month</Button>
      {!available && <Notice>Payments are not set up on this server yet. Add the Razorpay keys to turn them on.</Notice>}
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
    </div>
  );
}

export function ManageSubscription({ canCancel, paidUntil }: { canCancel: boolean; paidUntil: string | null }) {
  const { busy, message, run } = useBillingTask();
  return (
    <div className="grid justify-items-start gap-3">
      <div className="flex flex-wrap gap-2">
        <Button variant="quiet" busy={busy === "sync"} disabled={busy !== null} onClick={() => void run("sync", async () => {
          const { active } = await api<{ active: boolean }>("POST", "/api/billing/sync");
          return active ? { tone: "success", text: "Up to date. Premium is on." } : { tone: "info", text: "Up to date. No active Premium payment was found." };
        })}>Check payment status</Button>
        {canCancel && <ConfirmButton label="Cancel Premium" busy={busy === "cancel"} title="Cancel Premium?" confirmLabel="Cancel Premium"
          body={paidUntil ? `You will not be charged again. Premium stays on until ${paidUntil}, and your invoices stay available after that.` : "The subscription will be closed and you will not be charged."}
          onConfirm={() => void run("cancel", async () => { await api("POST", "/api/billing/cancel"); return { tone: "success", text: "Cancelled. You will not be charged again." }; })} />}
      </div>
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
    </div>
  );
}
