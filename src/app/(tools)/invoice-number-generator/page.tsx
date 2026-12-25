import { NumberGenerator } from "@/components/tools/number-generator";
import { ToolPage } from "@/components/tools/tool-page";
import { AppLink } from "@/components/ui/app-link";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Invoice number generator for GST",
  description: "Build an invoice number series that follows GST Rule 46: up to 16 characters, unique in the financial year. Copy the list free.",
  path: "/invoice-number-generator",
});

export default function Page() {
  return (
    <ToolPage
      raised
      slug="invoice-number-generator"
      title="Invoice number generator"
      intro="Set the pattern once and get a series that fits the GST rule."
      tool={<NumberGenerator />}
      related={["receipt-generator", "delivery-challan-generator", "gst-calculator"]}
      guide={{
        title: "What Rule\u00a046 asks for",
        body: (
          <>
            <p>Rule 46 of the CGST Rules says a tax invoice needs a consecutive serial number that is:</p>
            <ul>
            <li>no longer than 16 characters</li>
            <li>made of letters, digits, hyphens and slashes only</li>
            <li>unique for the financial year, April to March</li>
            </ul>
            <h3>More than one series is fine</h3>
            <p>You can run separate series for branches, counters or kinds of work. Give each its own prefix so that numbers never clash.</p>
            <h3>Do not leave gaps</h3>
            <p>If you cancel an invoice, keep its number and mark it cancelled. A missing number is the first thing an auditor asks about.</p>
            <h3>Starting again in April</h3>
            <p>You may restart at 1 each financial year or keep counting. Putting the year in the number makes a restart safe. Our <AppLink href="/dashboard/invoices/new">invoice editor</AppLink> suggests the next number and refuses a repeat within the year.</p>
          </>
        ),
      }}
      questions={[
        { q: "Can I start at a number other than 1?", a: "Yes. If you are moving from another system, start at the number after your last invoice." },
        { q: "Can the series contain spaces or a # sign?", a: "No. The rule allows letters, digits, hyphens and slashes, alone or together." },
        { q: "Do quotations and challans use the same series?", a: "Keep them separate. A quotation that never becomes a sale would otherwise leave a gap in your invoice numbers." },
      ]}
    />
  );
}
