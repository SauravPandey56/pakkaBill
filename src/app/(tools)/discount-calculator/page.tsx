import Link from "next/link";
import { DiscountCalculator } from "@/components/tools/discount-calculator";
import { ToolPage } from "@/components/tools/tool-page";
import { AppLink } from "@/components/ui/app-link";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Discount calculator: final price and savings",
  description: "Find the price after one discount or two, what the customer saves, or the percentage between two prices. In rupees, free.",
  path: "/discount-calculator",
});

export default function Page() {
  return (
    <ToolPage
      raised
      slug="discount-calculator"
      title="Discount calculator"
      intro="Price after one discount or two, or the percentage between two prices."
      tool={<DiscountCalculator />}
      related={["profit-margin-calculator", "gst-calculator", "quotation-generator"]}
      guide={{
        title: "Two discounts do not add up",
        body: (
          <>
            <p>“20% plus 10% off” is not 30%. The second discount applies to the price that is already reduced. On ₹1,000, the first takes it to ₹800 and the second to ₹720. That is 28% off in all.</p>
            <h3>Discount and GST</h3>
            <p>A discount given at the time of sale and shown on the invoice lowers the value that GST is charged on. Take the discount off first, then add the tax. Our <AppLink href="/dashboard/invoices/new">invoices</AppLink> do it in that order.</p>
            <h3>What it does to your profit</h3>
            <p>A discount comes straight out of your margin. If you keep 25% of the price and give 10% off, you have not given up a tenth of your profit. You have given up 40% of it. Check with the <Link href="/profit-margin-calculator">profit margin calculator</Link> before you print the banner.</p>
          </>
        ),
      }}
      questions={[
        { q: "Does the order of two discounts matter?", a: "The final price is the same either way, apart from a paisa of rounding. 20% then 10% gives the same price as 10% then 20%." },
        { q: "How do I give a discount after the invoice is issued?", a: "Usually with a credit note. GST can be adjusted only if the discount was agreed before or at the time of supply and can be linked to the invoice. Ask your accountant." },
        { q: "Can I use rupees off instead of percent?", a: "Yes. Choose “Discount %”, enter the price you want to charge, and the percentage is worked out for you." },
      ]}
    />
  );
}
