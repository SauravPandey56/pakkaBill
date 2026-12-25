import { formatIsoDate } from "@/lib/dates";
import { amountInWords, formatINR, formatScaled, parseDecimal, trimDecimal } from "@/lib/money";
import type { GstResult, SupplyType } from "@/modules/gst/engine";
import { supplyTypeFor } from "@/modules/gst/engine";
import { OTHER_COUNTRY, stateName, stateTaxLabel } from "@/modules/gst/states";
import type { LineDocument, LineDocumentKind, ReceiptInput } from "./schema";

/**
 * The single description of what a printed document says. The on-screen preview
 * and the PDF both render this, so they cannot disagree.
 */
export interface DocumentView {
  title: string;
  status: "DRAFT" | "PAID" | "CANCELLED" | null;
  seller: { name: string; lines: string[] };
  customer: { heading: string; name: string; lines: string[] };
  meta: { label: string; value: string }[];
  showTax: boolean;
  showHsn: boolean;
  showDiscount: boolean;
  rows: DocumentRow[];
  totals: { label: string; value: string }[];
  grandTotal: { label: string; value: string };
  words: string;
  taxSummary: { columns: string[]; rows: string[][] } | null;
  payment: { label: string; value: string }[];
  sections: { heading: string; body: string }[];
  statements: string[];
  signatory: { forName: string; name: string };
}

export interface DocumentRow {
  serial: string;
  name: string;
  description: string;
  hsn: string;
  quantity: string;
  price: string;
  discount: string;
  taxable: string;
  rate: string;
  tax: string;
  total: string;
}

const amount = (paise: bigint) => formatINR(paise, { symbol: false });

const contactLines = (party: { address: string; gstin: string; email: string; phone: string }, state?: string) => [
  ...party.address.split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
  ...(state ? [state] : []),
  ...(party.gstin ? [`GSTIN ${party.gstin}`] : []),
  ...(party.phone ? [party.phone] : []),
  ...(party.email ? [party.email] : []),
];

/** Rule 46 and Rule 49: a supply with no taxable or zero-rated line is a bill of supply. */
export function documentTitle(kind: LineDocumentKind, doc: LineDocument): string {
  if (kind === "QUOTATION") return "Quotation";
  if (kind === "PROFORMA") return "Proforma Invoice";
  if (kind === "CHALLAN") return "Delivery Challan";
  if (doc.taxMode === "NONE") return "Invoice";
  return doc.items.some((item) => item.treatment === "TAXABLE" || item.treatment === "ZERO_RATED")
    ? "Tax Invoice"
    : "Bill of Supply";
}

function taxSummary(doc: LineDocument, result: GstResult, supplyType: SupplyType) {
  const groups = new Map<string, { hsn: string; rate: bigint; taxable: bigint; cgst: bigint; sgst: bigint; igst: bigint }>();
  doc.items.forEach((item, i) => {
    const line = result.lines[i]!;
    const key = `${item.hsnSac}|${line.rate}`;
    const group = groups.get(key) ?? { hsn: item.hsnSac, rate: line.rate, taxable: 0n, cgst: 0n, sgst: 0n, igst: 0n };
    group.taxable += line.taxable;
    group.cgst += line.cgst;
    group.sgst += line.sgst;
    group.igst += line.igst;
    groups.set(key, group);
  });
  const percent = (scaled: bigint, scale: number) => `${trimDecimal(formatScaled(scaled, scale))}%`;
  const second = stateTaxLabel(doc.placeOfSupply);
  return supplyType === "INTRA"
    ? {
        columns: ["HSN/SAC", "Taxable value", "CGST rate", "CGST", `${second} rate`, second],
        rows: [...groups.values()].map((g) => {
          const half = percent(g.rate * 10n / 2n, 3);
          return [g.hsn || "-", amount(g.taxable), half, amount(g.cgst), half, amount(g.sgst)];
        }),
      }
    : {
        columns: ["HSN/SAC", "Taxable value", "IGST rate", "IGST"],
        rows: [...groups.values()].map((g) => [g.hsn || "-", amount(g.taxable), percent(g.rate, 2), amount(g.igst)]),
      };
}

export function buildDocumentView(kind: LineDocumentKind, doc: LineDocument, result: GstResult): DocumentView {
  const { totals } = result;
  const gst = doc.taxMode === "GST";
  const supplyType = supplyTypeFor(doc.seller.stateCode, doc.placeOfSupply);
  const zeroRated = gst && doc.items.some((item) => item.treatment === "ZERO_RATED");

  const meta = [
    { label: kind === "CHALLAN" ? "Challan no." : kind === "QUOTATION" ? "Quotation no." : "Invoice no.", value: doc.number },
    { label: "Date", value: formatIsoDate(doc.issueDate) },
  ];
  if (doc.dueDate) meta.push({ label: "Due date", value: formatIsoDate(doc.dueDate) });
  if (doc.validUntil) meta.push({ label: "Valid until", value: formatIsoDate(doc.validUntil) });
  if (doc.placeOfSupply && (gst || kind === "CHALLAN")) {
    const code = doc.placeOfSupply === OTHER_COUNTRY ? "" : ` (${doc.placeOfSupply})`;
    meta.push({ label: "Place of supply", value: `${stateName(doc.placeOfSupply)}${code}` });
  }
  if (doc.reason) meta.push({ label: "Reason", value: doc.reason });
  if (doc.transporter) meta.push({ label: "Transporter", value: doc.transporter });
  if (doc.vehicleNumber) meta.push({ label: "Vehicle no.", value: doc.vehicleNumber });
  if (doc.ewayBill) meta.push({ label: "E-way bill", value: doc.ewayBill });

  const totalRows = [{ label: gst && doc.pricesIncludeTax ? "Subtotal (incl. GST)" : "Subtotal", value: amount(totals.subtotal) }];
  if (totals.discount > 0n) totalRows.push({ label: "Discount", value: `-${amount(totals.discount)}` });
  if (gst) {
    totalRows.push({ label: "Taxable value", value: amount(totals.taxable) });
    if (supplyType === "INTRA") {
      totalRows.push({ label: "CGST", value: amount(totals.cgst) });
      totalRows.push({ label: stateTaxLabel(doc.placeOfSupply), value: amount(totals.sgst) });
    } else {
      totalRows.push({ label: "IGST", value: amount(totals.igst) });
    }
  }
  if (totals.roundOff !== 0n) totalRows.push({ label: "Round off", value: amount(totals.roundOff) });

  const treatmentLabel = { TAXABLE: "", ZERO_RATED: "Zero-rated", NIL_RATED: "Nil-rated", EXEMPT: "Exempt" } as const;

  const statements: string[] = [];
  if (kind === "INVOICE" && gst) statements.push("Tax payable on reverse charge: No");
  if (zeroRated) {
    statements.push("Supply meant for export or for supply to an SEZ unit or developer under bond or letter of undertaking, without payment of integrated tax.");
  }
  if (gst && doc.placeOfSupply === OTHER_COUNTRY && doc.items.some((item) => item.treatment === "TAXABLE")) {
    statements.push("Supply meant for export, on payment of integrated tax.");
  }
  if (kind === "PROFORMA") statements.push("This is a proforma invoice. It is not a tax invoice and no input tax credit can be claimed on it.");
  if (kind === "QUOTATION") statements.push("This is a quotation, not a demand for payment.");

  return {
    title: documentTitle(kind, doc),
    status: doc.status && doc.status !== "ISSUED" ? doc.status : null,
    seller: { name: doc.seller.name, lines: contactLines(doc.seller, stateName(doc.seller.stateCode)) },
    customer: {
      heading: kind === "CHALLAN" ? "Deliver to" : kind === "QUOTATION" ? "Quotation for" : "Bill to",
      name: doc.customer.name,
      lines: contactLines(doc.customer),
    },
    meta,
    showTax: gst,
    showHsn: doc.items.some((item) => item.hsnSac),
    showDiscount: totals.discount > 0n,
    rows: doc.items.map((item, i) => {
      const line = result.lines[i]!;
      return {
        serial: String(i + 1),
        name: item.name,
        description: item.description,
        hsn: item.hsnSac,
        quantity: `${trimDecimal(item.quantity)}${item.unit ? ` ${item.unit}` : ""}`,
        price: formatINR(parseDecimal(item.unitPrice, 2) ?? 0n, { symbol: false }),
        discount: amount(line.discount),
        taxable: amount(line.taxable),
        rate: treatmentLabel[item.treatment] || `${trimDecimal(formatScaled(line.rate, 2))}%`,
        tax: amount(line.tax),
        total: amount(line.total),
      };
    }),
    totals: totalRows,
    grandTotal: { label: kind === "CHALLAN" ? "Total value" : "Grand total", value: formatINR(totals.grandTotal) },
    words: amountInWords(totals.grandTotal),
    taxSummary: gst ? taxSummary(doc, result, supplyType) : null,
    payment: kind === "CHALLAN" ? [] : [
      { label: "Bank", value: doc.payment.bankName },
      { label: "Account name", value: doc.payment.accountName },
      { label: "Account no.", value: doc.payment.accountNumber },
      { label: "IFSC", value: doc.payment.ifsc },
      { label: "UPI", value: doc.payment.upiId },
    ].filter((row) => row.value),
    sections: [
      { heading: "Payment terms", body: doc.paymentTerms },
      { heading: "Notes", body: doc.notes },
    ].filter((section) => section.body),
    statements,
    signatory: { forName: doc.seller.name, name: doc.signatoryName },
  };
}

export interface ReceiptView {
  number: string;
  date: string;
  seller: { name: string; lines: string[] };
  customer: { name: string; lines: string[] };
  amount: string;
  words: string;
  rows: { label: string; value: string }[];
  notes: string;
  signatory: { forName: string; name: string };
}

export function buildReceiptView(receipt: ReceiptInput): ReceiptView {
  const paise = parseDecimal(receipt.amount, 2) ?? 0n;
  return {
    number: receipt.number,
    date: formatIsoDate(receipt.issueDate),
    seller: { name: receipt.seller.name, lines: contactLines(receipt.seller, stateName(receipt.seller.stateCode)) },
    customer: { name: receipt.customer.name, lines: contactLines(receipt.customer) },
    amount: formatINR(paise),
    words: amountInWords(paise),
    rows: [
      { label: "Received towards", value: receipt.towards },
      { label: "Payment mode", value: receipt.mode },
      ...(receipt.reference ? [{ label: "Reference", value: receipt.reference }] : []),
    ],
    notes: receipt.notes,
    signatory: { forName: receipt.seller.name, name: receipt.signatoryName },
  };
}
