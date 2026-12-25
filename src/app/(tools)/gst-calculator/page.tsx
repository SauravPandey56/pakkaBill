import { GstCalculator } from "@/components/tools/gst-calculator";
import { ToolPage } from "@/components/tools/tool-page";
import { AppLink } from "@/components/ui/app-link";
import { formatINR } from "@/lib/money";
import { pageMetadata } from "@/lib/site";
import { gstOnAmount } from "@/modules/tools/calculators";

export const metadata = pageMetadata({
  title: "GST calculator: add or remove GST",
  description: "Add GST to a price or take it out, at 5, 18, 40 percent or any rate. Shows CGST and SGST, or IGST, to the paisa.",
  path: "/gst-calculator",
});

const AMOUNTS = ["100", "500", "1000", "5000", "10000", "50000", "100000"];
const TABLE_RATES = ["5", "18", "40"];

/** GST on round amounts, worked out by the same engine when the page is built. */
const GstTable = () => (
  <table className="table num mt-4">
    <thead><tr><th scope="col">Price</th>{TABLE_RATES.map((rate) => <th key={rate} scope="col" className="text-right! whitespace-normal!">{rate}% GST</th>)}</tr></thead>
    <tbody>{AMOUNTS.map((amount) => (
      <tr key={amount}>
        <th scope="row" className="border-rule!">{formatINR(amount, { trimPaise: true })}</th>
        {TABLE_RATES.map((rate) => <td key={rate} className="text-right">{formatINR(gstOnAmount({ amount, rate, includesGst: false, supplyType: "INTRA" }).tax, { trimPaise: true })}</td>)}
      </tr>
    ))}</tbody>
  </table>
);

export default function Page() {
  return (
    <ToolPage
      raised
      slug="gst-calculator"
      title="GST calculator"
      intro="Add GST to a price, or find the price inside a GST-inclusive amount."
      tool={<GstCalculator />}
      related={["discount-calculator", "profit-margin-calculator", "quotation-generator"]}
      guide={{
        title: "How the sum works",
        body: (
          <>
            <h3>Adding GST</h3>
            <p>Multiply the price by the rate and divide by 100. On ₹10,000 at 18%, GST is ₹1,800 and the customer pays ₹11,800.</p>
            <h3>Taking GST out</h3>
            <p>Do not subtract 18% from the total. That gives the wrong answer, because the tax was worked out on the smaller, original price. Divide the total by 118 and multiply by 100 instead. ₹11,800 divided by 118, times 100, is ₹10,000.</p>
            <h3>GST on common amounts</h3>
            <GstTable />
            <h3>Which tax to show</h3>
            <p>When you and the place of supply are in the same state, GST is split equally into CGST and SGST. Some union territories use UTGST in place of SGST. When they are in different states, the whole amount is IGST. The customer pays the same total either way.</p>
            <h3>Rounding</h3>
            <p>Each half of the tax is rounded to the nearest paisa. On very small amounts the two halves can add up to one paisa more or less than the full rate would give. This calculator uses the same rounding as our <AppLink href="/dashboard/invoices/new">GST invoices</AppLink>.</p>
          </>
        ),
      }}
      questions={[
        { q: "Which GST rate applies to my product?", a: "It depends on the HSN or SAC code. Since 22 September 2025 most goods and services are at 5% or 18%, with 40% on a short list of luxury and sin goods. A few items, such as gold jewellery at 3%, have their own rate. Check the current notification or ask your accountant." },
        { q: "Why are 12% and 28% still in the list?", a: "Those rates were withdrawn for most supplies on 22 September 2025. You may still need them to check an older bill or issue a credit note against one." },
        { q: "Can I use this for a tax-inclusive MRP?", a: "Yes. Choose “Take GST out” and enter the MRP. The first line is the price before tax." },
      ]}
    />
  );
}
