import { DocumentTool } from "@/components/tools/document-tool";
import { ToolPage } from "@/components/tools/tool-page";
import { AppLink } from "@/components/ui/app-link";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Delivery challan generator, PDF in three copies",
  description: "Make a delivery challan for job work, sale on approval, exhibition or branch transfer. Three marked copies, free PDF, no sign-up.",
  path: "/delivery-challan-generator",
});

export default function Page() {
  return (
    <ToolPage
      slug="delivery-challan-generator"
      title="Delivery challan generator"
      intro="For goods that move without a sale, such as job work or approval."
      tool={<DocumentTool kind="CHALLAN" />}
      related={["quotation-generator", "invoice-number-generator", "receipt-generator"]}
      guide={{
        title: "When a challan replaces an invoice",
        body: (
          <>
            <p>Rule 55 of the CGST Rules allows a delivery challan when goods leave your place for a reason other than a sale at that moment.</p>
            <ul>
            <li>Sending material to a job worker, or getting it back.</li>
            <li>Goods sent on approval, or to an exhibition.</li>
            <li>Goods sent for repair, or moved between your own premises under one GSTIN.</li>
            </ul>
            <h3>Three copies</h3>
            <p>The rule asks for three: the original for the consignee, the duplicate for the transporter and the triplicate for you. The PDF contains all three, marked.</p>
            <h3>Value and tax</h3>
            <p>Show the taxable value even when nothing is sold. If the movement is itself a supply, turn on “Charge GST” to show the tax too.</p>
            <h3>If the goods are sold later</h3>
            <p>Issue a <AppLink href="/dashboard/invoices/new">tax invoice</AppLink> at the time of sale and mention the challan number on it.</p>
          </>
        ),
      }}
      questions={[
        { q: "Do I still need an e-way bill?", a: "Usually, when the goods are worth more than ₹50,000, even if they are not being sold. Limits and exemptions differ by state. You make the e-way bill on the government portal and can enter its number here." },
        { q: "How should challans be numbered?", a: "In one or more running series of up to 16 characters. Keep them apart from your invoice series. Here they start with DC." },
        { q: "Does the challan say the goods are returnable?", a: "Use the notes field for that, along with the expected return date." },
      ]}
    />
  );
}
