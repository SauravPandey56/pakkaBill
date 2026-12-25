import { ReceiptTool } from "@/components/tools/receipt-tool";
import { ToolPage } from "@/components/tools/tool-page";
import { AppLink } from "@/components/ui/app-link";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Payment receipt generator, PDF in rupees",
  description: "Make a payment receipt with the amount in words, payment mode and signature line. Download the PDF free, no sign-up.",
  path: "/receipt-generator",
});

export default function Page() {
  return (
    <ToolPage
      slug="receipt-generator"
      title="Receipt generator"
      intro="Acknowledge a payment in writing, with the amount in words."
      tool={<ReceiptTool />}
      related={["quotation-generator", "invoice-number-generator", "gst-calculator"]}
      guide={{
        title: "What a receipt has to say",
        body: (
          <>
            <p>A receipt proves that money changed hands. It should name who paid, who received, how much, when, how, and what for.</p>
            <h3>Amount in words</h3>
            <p>Figures are easy to alter. Words are not. This page writes them for you in lakh and crore.</p>
            <h3>Reference number</h3>
            <p>For UPI, bank transfer or cheque, add the transaction or cheque number. It lets both sides match the receipt to a bank statement.</p>
            <h3>Receipt or invoice?</h3>
            <p>An invoice asks for payment and shows the tax. A receipt confirms that payment arrived. A sale often needs both, so make the <AppLink href="/dashboard/invoices/new">GST invoice</AppLink> as well.</p>
          </>
        ),
      }}
      questions={[
        { q: "Can the customer claim GST with this receipt?", a: "No. Input tax credit needs a tax invoice or another document listed in the GST rules. This is a plain payment receipt." },
        { q: "I took an advance. Is this enough?", a: "A GST-registered business that receives an advance may have to issue a receipt voucher with the tax details set out in Rule 50. This receipt does not contain all of them. Ask your accountant which document you need." },
        { q: "Do I need a revenue stamp?", a: "Receipts for cash above ₹5,000 have traditionally needed a one-rupee revenue stamp under the Indian Stamp Act. Leave room by the signature if that applies to you, and check your state's rule." },
      ]}
    />
  );
}
