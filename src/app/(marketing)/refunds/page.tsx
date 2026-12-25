import Link from "next/link";
import { LegalPage } from "@/components/marketing/legal";
import { brand } from "@/config/brand";
import { FREE_INVOICE_LIMIT, PREMIUM_PRICE_LABEL } from "@/config/plans";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({ title: "Refund policy", description: `When a ${brand.name} Premium payment is refunded, what a full or part refund does to your plan, and what happens to your invoices.`, path: "/refunds" });

export default function RefundsPage() {
  return (
    <LegalPage title="Refund policy" updated="25 December 2026" short={[
      "A full refund ends Premium as soon as Razorpay confirms it.",
      "A part refund does not end Premium.",
      "Your invoices and customer details are never deleted because of a refund.",
      "Cancelling is not a refund. It stops the next payment and Premium runs to the end of the month.",
    ]}>
      <p>This policy covers payments for {brand.name} Premium, which costs {PREMIUM_PRICE_LABEL} a month. It is part of our <Link href="/terms">terms and conditions</Link>.</p>
      <h2>When we refund</h2>
      <p>Months already used are not refunded, except where the law requires it. If you were charged by mistake, <Link href="/contact">write to us</Link> with your Razorpay payment ID. You will find it under Billing in your dashboard.</p>
      <h2>Full refund</h2>
      <ul>
        <li>Premium ends at once when Razorpay confirms that the whole payment has been refunded. Asking for a refund does not end it, and neither does a refund that is still being processed.</li>
        <li>The subscription is cancelled, so it does not renew.</li>
        <li>Several part refunds that add up to the whole payment count as a full refund.</li>
        <li>If the refund is for an earlier month and you have paid for the present one, Premium stays on until the end of the month you have paid for.</li>
      </ul>
      <h2>Part refund</h2>
      <p>If we refund only part of a payment, Premium stays on and renews as before.</p>
      <h2>If a refund fails</h2>
      <p>Nothing changes on your account. Premium stays on until a full refund goes through.</p>
      <h2>Your invoices after a full refund</h2>
      <ul>
        <li>All your invoices, customer details and history stay in your account. You can open, edit and download them.</li>
        <li>PDFs you have already downloaded or sent do not change.</li>
        <li>PDFs you make after the refund follow the free plan: they carry the watermark and do not use your logo, brand colour or Premium templates.</li>
        <li>You can make {FREE_INVOICE_LIMIT} invoices a calendar month. Invoices you made on Premium earlier in the same month count towards that.</li>
      </ul>
      <h2>How you hear about it</h2>
      <p>We email you when a refund is confirmed, and show it under Billing. The money goes back the way you paid, usually within 3 to 5 working days, though some banks take longer to show it.</p>
      <h2>Starting again</h2>
      <p>You can get Premium again at any time. That starts a new subscription with a new payment.</p>
    </LegalPage>
  );
}
