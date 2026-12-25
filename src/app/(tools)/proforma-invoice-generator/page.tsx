import { DocumentTool } from "@/components/tools/document-tool";
import { ToolPage } from "@/components/tools/tool-page";
import { AppLink } from "@/components/ui/app-link";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Proforma invoice generator, free PDF",
  description: "Make a proforma invoice with GST, validity and bank details, then convert it to a tax invoice. Free A4 PDF without sign-up.",
  path: "/proforma-invoice-generator",
});

export default function Page() {
  return (
    <ToolPage
      slug="proforma-invoice-generator"
      title="Proforma invoice generator"
      intro="Give a buyer the full cost, tax included, before you supply."
      tool={<DocumentTool kind="PROFORMA" />}
      related={["quotation-generator", "delivery-challan-generator", "gst-calculator"]}
      guide={{
        title: "When to send a proforma",
        body: (
          <>
            <p>A proforma looks like an invoice, but it comes before the sale is final. Buyers ask for one when they need paper to release money.</p>
            <ul>
            <li>A company needs it to raise a purchase order or approve an advance.</li>
            <li>A bank wants it for a machinery or vehicle loan.</li>
            <li>An overseas buyer needs it for an import licence or letter of credit.</li>
            </ul>
            <h3>Number it separately</h3>
            <p>Keep proforma numbers out of your tax invoice series. If the sale falls through, your invoice numbers still run without a gap. Here they start with PI.</p>
            <h3>Add bank details</h3>
            <p>A proforma is often paid from directly. Fill in “Payment details” so that the buyer does not have to ask.</p>
            <h3>After you supply</h3>
            <p>Issue the real <AppLink href="/dashboard/invoices/new">tax invoice</AppLink>. “Turn into an invoice” carries everything across.</p>
          </>
        ),
      }}
      questions={[
        { q: "How is a proforma different from a quotation?", a: "A quotation is an offer that the buyer may still negotiate. A proforma usually follows agreement on price and is laid out like the final invoice. Neither is a tax invoice." },
        { q: "Do I pay GST when I issue a proforma?", a: "Issuing it does not create a GST liability by itself. Receiving an advance against it can, especially for services. Check with your accountant." },
        { q: "Can the buyer claim credit on it?", a: "No. Input tax credit needs the tax invoice." },
      ]}
    />
  );
}
