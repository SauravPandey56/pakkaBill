import Link from "next/link";
import { MarginCalculator } from "@/components/tools/margin-calculator";
import { ToolPage } from "@/components/tools/tool-page";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata({
  title: "Profit margin calculator: margin and markup",
  description: "Work out profit margin and markup from cost and price, or find the selling price for the margin you want. In rupees, free.",
  path: "/profit-margin-calculator",
});

export default function Page() {
  return (
    <ToolPage
      raised
      slug="profit-margin-calculator"
      title="Profit margin calculator"
      intro="See what you keep from each sale, or find the price for the margin you want."
      tool={<MarginCalculator />}
      related={["discount-calculator", "gst-calculator", "quotation-generator"]}
      guide={{
        title: "Margin is not markup",
        body: (
          <>
            <p>Both describe the same profit, measured against different things.</p>
            <ul>
            <li><strong>Margin</strong> is profit as a share of the selling price.</li>
            <li><strong>Markup</strong> is profit as a share of the cost.</li>
            </ul>
            <p>Buy at ₹800 and sell at ₹1,000. The profit is ₹200. That is a 20% margin and a 25% markup.</p>
            <h3>The usual mistake</h3>
            <p>Someone who wants a 30% margin adds 30% to the cost. ₹1,000 becomes ₹1,300, and the margin is only 23.08%. To keep 30% of the price, the price has to be ₹1,428.57.</p>
            <h3>Leave GST out of both numbers</h3>
            <p>GST you collect belongs to the government, so it is not part of your price. If you can claim credit for the GST on your purchase, leave that out of the cost as well. The <Link href="/gst-calculator">GST calculator</Link> takes tax out of an inclusive price.</p>
          </>
        ),
      }}
      questions={[
        { q: "What is a good profit margin?", a: "It varies a lot by trade. Groceries run on thin margins and high turnover, while custom work needs far more. Compare with your own last year before you compare with others." },
        { q: "Should rent and salaries go in the cost?", a: "This page works out the margin on one item. Rent and salaries are paid from the total of those margins. To include them, add a share per item to the cost." },
        { q: "Why can a margin never reach 100%?", a: "The margin is what is left of the price after the cost. If the item cost you anything at all, some of the price is used up." },
      ]}
    />
  );
}
