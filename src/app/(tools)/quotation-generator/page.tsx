import { DocumentTool } from "@/components/tools/document-tool";
import { ToolPage } from "@/components/tools/tool-page";
import { AppLink } from "@/components/ui/app-link";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Quotation generator with GST and PDF",
  description: "Make a GST quotation online, download it as an A4 PDF and turn it into an invoice when the customer says yes. No sign-up.",
  path: "/quotation-generator",
});

export default function Page() {
  return (
    <ToolPage
      slug="quotation-generator"
      title="Quotation generator"
      intro="Fill in the job and the prices. Download the PDF, or turn it into an invoice later."
      tool={<DocumentTool kind="QUOTATION" />}
      related={["proforma-invoice-generator", "gst-calculator", "profit-margin-calculator"]}
      guide={{
        title: "A quotation that gets answered",
        body: (
          <>
            <h3>Say how long the price holds</h3>
            <p>Costs move. A “valid until” date protects you if the customer comes back three months later, and gives them a reason to decide.</p>
            <h3>Show GST separately</h3>
            <p>A business buyer who can claim input tax credit compares prices before tax. A household compares the final amount. Showing both answers either question.</p>
            <h3>Break the job into lines</h3>
            <p>“Kitchen work, ₹85,000” invites haggling. Separate lines for material, labour and delivery show what the money is for, and let the customer drop a line in place of the whole job.</p>
            <h3>When they agree</h3>
            <p>Choose “Turn into an invoice”. The customer, items and tax move to the <AppLink href="/dashboard/invoices/new">invoice editor</AppLink>, where you only check the number and date. You need a free account to save the invoice.</p>
          </>
        ),
      }}
      questions={[
        { q: "Is a quotation a tax invoice?", a: "No. It is an offer. It creates no tax liability, and the buyer cannot claim input tax credit from it. Issue a tax invoice when you supply the goods or service." },
        { q: "Do you keep a copy of my quotation?", a: "No. The PDF is made on our server and sent straight back to you. We do not store it, so keep the file." },
        { q: "Can I make a quotation without a GSTIN?", a: "Yes. Turn off “Charge GST” and the tax columns disappear." },
      ]}
    />
  );
}
