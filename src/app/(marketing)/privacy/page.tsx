import Link from "next/link";
import { AnalyticsSetting } from "@/components/layout/analytics";
import { LegalPage } from "@/components/marketing/legal";
import { brand } from "@/config/brand";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({ title: "Privacy policy", description: `What ${brand.name} stores, why, who else handles it, and how to have it removed.`, path: "/privacy" });

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy" updated="25 December 2026" aside={<AnalyticsSetting />} short={[
      "Your invoices are used to run your account and for nothing else.",
      "Documents made with the free tools are never saved.",
      "Card numbers and UPI PINs go to Razorpay and never reach us.",
      "Write to us to get a copy of your data or have your account deleted.",
    ]}>
      <p>This policy covers {brand.name}, run by {brand.legalEntity}. It says what we keep, why we keep it, and what you can ask us to do with it.</p>
      <h2>What we store</h2>
      <ul>
        <li><strong>Your account:</strong> name, email address, a one-way hash of your password, and your Google account id if you sign in with Google.</li>
        <li><strong>Your business details:</strong> name, address, GSTIN, phone, bank account, UPI ID, logo and signature, if you add them.</li>
        <li><strong>Your invoices:</strong> the customers, items, amounts and tax you enter.</li>
        <li><strong>Payments:</strong> Razorpay&rsquo;s ids, the amount, the status and the kind of method used. Card numbers and UPI PINs go to Razorpay and never reach us.</li>
        <li><strong>Security records:</strong> active sessions with the browser name, and short-lived counters keyed by a scrambled form of your email or network address, used to stop password guessing.</li>
      </ul>
      <h2>What we do not store</h2>
      <p>Documents made with the free tools are turned into a PDF and discarded. They are never saved to our database.</p>
      <h2>Why we use it</h2>
      <p>To make your documents, run your account, take payment for Premium, answer you, and keep accounts safe. We do not sell data and do not use your invoices for advertising.</p>
      <h2>Who else handles it</h2>
      <ul>
        <li><strong>Razorpay</strong> takes subscription payments.</li>
        <li><strong>Google</strong> confirms your identity if you choose Google sign-in.</li>
        <li><strong>Google Analytics</strong> counts visits, only if you allow it. It receives page addresses without ids, and event names such as &ldquo;PDF downloaded&rdquo;. It never receives names, amounts or invoice contents.</li>
        <li><strong>Our email and hosting providers</strong> process data on our behalf.</li>
      </ul>
      <h2>Cookies</h2>
      <p>We set one cookie that keeps you signed in, and short-lived ones during sign-up and Google sign-in. Your analytics choice is kept in your browser. Analytics cookies are set only after you allow them, and are removed if you turn analytics off on this page.</p>
      <h2>How long we keep it</h2>
      <p>Your account and invoices stay until you ask us to delete them. Payment records are kept for as long as Indian tax and accounting law requires. Sign-in codes stop working after five minutes.</p>
      <h2>Your choices</h2>
      <p>You can correct your details in the dashboard. To get a copy of your data, close your account or have it deleted, <Link href="/contact">write to us</Link> from the email address on the account.</p>
      <h2>Your customers</h2>
      <p>You decide which customer details go on an invoice, and you are responsible for having the right to use them. We hold them only to provide the service to you.</p>
    </LegalPage>
  );
}
