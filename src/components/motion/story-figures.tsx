import { DocumentSheet, Watermark } from "@/components/invoice/document-sheet";
import type { DocumentView } from "@/modules/documents/view";

const totalOf = (view: DocumentView, label: string) => view.totals.find((row) => row.label === label)?.value ?? "";

/** The rough note a sale starts from. */
export function Chit() {
  return (
    <div className="tear w-full bg-canary-pale px-6 pb-8 pt-6 text-ink-2 shadow-sheet" style={{ fontStretch: "84%", fontSize: "clamp(1.125rem, 1.9vw, 1.75rem)", lineHeight: 1.75 }}>
      <p>Sample Stores, Nashik</p>
      <p>rack 5 shelf, 2 nos @1500</p>
      <p>fitting + delivery 850</p>
      <p className="line-through decoration-2">total 3850</p>
      <p>GST alag, bill bhejna hai</p>
    </div>
  );
}

export function EditorCard({ view }: { view: DocumentView }) {
  const rack = view.rows[0]!;
  const fields = [["Customer", view.customer.name, "col-span-6"], ["Item", rack.name, "col-span-6"], ["Quantity", rack.quantity, "col-span-2"], ["Price", rack.price, "col-span-2"], ["GST", rack.rate, "col-span-2"]];
  return (
    <div className="grid w-full grid-cols-6 gap-4 bg-paper p-6 lg:gap-6 lg:p-8 text-ink shadow-sheet">
      {fields.map(([label, value, span]) => (
        <div key={label} className={span}>
          <p className="mb-1 text-sm font-semibold">{label}</p>
          <p className="num rounded-control border border-edge bg-sheet px-3 pb-1.5 pt-2"><span data-s="typed" className="inline-block">{value}</span></p>
        </div>
      ))}
    </div>
  );
}

export function ItemsCard({ view }: { view: DocumentView }) {
  return (
    <div className="w-full overflow-hidden bg-sheet p-6 text-ink lg:p-8 shadow-sheet">
      <table className="num w-full text-sm lg:text-base">
        <thead><tr className="border-b-2 border-ink text-left"><th className="py-2 font-semibold">Item</th><th className="font-semibold">HSN/SAC</th><th className="text-right font-semibold">Qty</th><th className="text-right font-semibold">Taxable</th></tr></thead>
        <tbody>
          {view.rows.map((row) => (
            <tr key={row.serial} data-s="row" className="border-b border-rule"><td className="py-3 pr-2 font-semibold">{row.name}</td><td>{row.hsn}</td><td className="text-right">{row.quantity}</td><td className="text-right">{row.taxable}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function GstCard({ view }: { view: DocumentView }) {
  const half = "flex flex-col justify-between sm:flex-row sm:items-baseline sm:gap-2 px-4 pb-2.5 pt-3.5 text-paper";
  return (
    <div className="num w-full bg-pink-pale p-6 text-ink lg:p-8 lg:text-lg shadow-sheet">
      <p className="flex justify-between font-semibold"><span>Taxable value</span><span>{totalOf(view, "Taxable value")}</span></p>
      <p className="mb-2 mt-5 text-sm font-semibold">Buyer in Maharashtra, same state</p>
      <div className="grid grid-cols-2 font-semibold">
        <p data-s="half-left" className={`${half} bg-rose`}><span>CGST 9%</span><span>{totalOf(view, "CGST")}</span></p>
        <p data-s="half-right" className={`${half} bg-rose`}><span>SGST 9%</span><span>{totalOf(view, "SGST")}</span></p>
      </div>
      <p className="mb-2 mt-5 text-sm font-semibold">Buyer in Gujarat, another state</p>
      <p data-s="igst" className={`${half} bg-ink font-semibold`}><span>IGST 18%</span><span>693.00</span></p>
    </div>
  );
}

/** The free PDF. Its watermark is a separate film so it can be lifted off. */
export function FreeSheet({ view }: { view: DocumentView }) {
  return (
    <div className="relative">
      <DocumentSheet view={view} />
      <div data-s="film" className="sheet absolute inset-0 shadow-none" style={{ background: "transparent" }}><div className="sheet-page"><Watermark /></div></div>
    </div>
  );
}

export const PremiumSheet = ({ view }: { view: DocumentView }) => <DocumentSheet view={view} templateKey="band" brandColor="#a92f52" />;

export function Copies({ view }: { view: DocumentView }) {
  return (
    <div className="relative mr-[22%] mt-[14%]">
      <div className="absolute inset-0 bg-canary shadow-sheet" style={{ transform: "translate(20%, -6%) rotate(4deg)" }} />
      <div className="absolute inset-0 bg-pink shadow-sheet" style={{ transform: "translate(10%, -3%) rotate(2deg)" }} />
      <div className="relative"><DocumentSheet view={view} /></div>
    </div>
  );
}
