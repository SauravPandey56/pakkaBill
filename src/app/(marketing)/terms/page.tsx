import Link from "next/link";
import { LegalPage } from "@/components/marketing/legal";
import { brand } from "@/config/brand";
import { FREE_INVOICE_LIMIT, PREMIUM_PRICE_LABEL } from "@/config/plans";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({ title: "Terms and conditions", description: `The rules for using ${brand.name}, including plans, payment and what we are responsible for.`, path: "/terms" });

export default function TermsPage() {
  return (
    <LegalPage title="Terms and conditions" updated="25 December 2026" short={[
      `${FREE_INVOICE_LIMIT} invoices a month are free. Premium is ${PREMIUM_PRICE_LABEL} a month.`,
      "Cancel at any time. Premium runs to the end of the month you paid for.",
      "Your documents belong to you, and stay available when Premium ends.",
      "Check the tax on each document. We do the arithmetic, not the advice.",
    ]}>
      <p>These terms are between you and {brand.legalEntity}. By making an account you agree to them.</p>
      <h2>What the service does</h2>
      <p>{brand.name} helps you make invoices, quotations, receipts and similar documents. It does not file GST returns, create e-invoice numbers or e-way bills, or connect to any government system.</p>
      <h2>Your responsibility for documents</h2>
      <p>You choose the tax rate, the HSN or SAC code, the place of supply and everything else on a document. Check each one before you send it. The service does arithmetic and is not tax, legal or accounting advice.</p>
      <h2>Your account</h2>
      <p>Give correct details, keep your password private and tell us if someone else gets in. One person or business may not open several accounts to get around the free limit.</p>
      <h2>Free plan</h2>
      <p>The free plan covers {FREE_INVOICE_LIMIT} new invoices per calendar month, measured in Indian Standard Time. PDFs carry a watermark. Unused invoices do not carry over, and deleting an invoice does not give one back. Changing the number of an invoice you have issued counts as a new invoice.</p>
      <h2>Premium</h2>
      <ul>
        <li>Premium costs {PREMIUM_PRICE_LABEL} a month and renews every month through Razorpay until you cancel.</li>
        <li>You can cancel at any time in your dashboard. Premium then runs to the end of the month already paid for.</li>
        <li>If a renewal fails, Razorpay tries again. Premium stops if the payment does not go through.</li>
        <li>Months already used are not refunded, except where the law requires it. If you were charged by mistake, <Link href="/contact">tell us</Link>.</li>
        <li>If a payment is refunded in full, Premium ends as soon as Razorpay confirms the refund, and does not renew. A part refund does not end it. The <Link href="/refunds">refund policy</Link> has the details.</li>
        <li>When Premium ends, your invoices stay available on the free plan.</li>
      </ul>
      <h2>Fair use</h2>
      <p>Do not use the service to make false or misleading documents, break the law, reach other people&rsquo;s data, or overload the system. We may suspend an account that does.</p>
      <h2>Your content</h2>
      <p>Your documents belong to you. You allow us to store and process them so that we can run the service.</p>
      <h2>Availability and liability</h2>
      <p>We work to keep the service available and correct, but we cannot promise it will never fail. Keep your own copies of important documents. As far as the law allows, our total liability is limited to what you paid us in the twelve months before the claim.</p>
      <h2>Changes and law</h2>
      <p>We will tell account holders by email before a change that affects them. These terms are governed by the laws of {brand.jurisdiction}.</p>
    </LegalPage>
  );
}
