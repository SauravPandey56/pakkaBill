import type { CSSProperties } from "react";
import { brand } from "@/config/brand";
import { DEFAULT_BRAND_COLOR, readableOn, templateStyle } from "@/modules/documents/templates";
import type { DocumentView, ReceiptView } from "@/modules/documents/view";

interface SheetProps {
  templateKey?: string;
  watermark?: boolean;
  brandColor?: string;
  logoUrl?: string | null;
  signatureUrl?: string | null;
}

const STATUS = { DRAFT: "Draft", PAID: "Paid", CANCELLED: "Cancelled" } as const;

export const Watermark = () => (
  <div className="sheet-watermark" aria-hidden="true">
    {[0, 1, 2].map((i) => <span key={i}>Made with {brand.name} Free</span>)}
  </div>
);

const brandStyle = (color = DEFAULT_BRAND_COLOR) => ({ "--sheet-brand": color, "--sheet-on-brand": readableOn(color) }) as CSSProperties;

/** Stands in for something not typed yet, and looks like it. */
const Blank = ({ children }: { children: string }) => <span className="sheet-blank">{children}</span>;

function Lines({ lines }: { lines: string[] }) {
  return <>{lines.map((line, i) => <p key={i}>{line}</p>)}</>;
}

function Signatory({ signatory, signatureUrl }: { signatory: DocumentView["signatory"]; signatureUrl?: string | null }) {
  return (
    <div className="ml-auto text-right" style={{ marginTop: "2em", width: "21em" }}>
      <p>For {signatory.forName}</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- private image from the API */}
      {signatureUrl ? <img src={signatureUrl} alt="Signature" className="ml-auto object-contain object-right" style={{ height: "4.2em" }} /> : <div style={{ height: "3.8em" }} />}
      <p className="font-semibold">{signatory.name || "\u00a0"}</p>
      <p className="sheet-muted">Authorised signatory</p>
    </div>
  );
}

const Footer = ({ watermark }: { watermark: boolean }) => (
  <p className="sheet-muted" style={{ marginTop: "auto", paddingTop: "2em", fontSize: "0.84em" }}>{watermark ? `Created with ${brand.name}, free plan` : "Computer-generated document"}</p>
);

/** The A4 page on screen. Draws the same DocumentView and template table as the PDF. */
export function DocumentSheet({ view, templateKey = "classic", watermark = false, brandColor, logoUrl, signatureUrl }: SheetProps & { view: DocumentView }) {
  const style = templateStyle(templateKey);
  const columns = [
    { key: "serial", label: "#", show: true }, { key: "name", label: "Item", show: true }, { key: "hsn", label: "HSN/SAC", show: view.showHsn },
    { key: "quantity", label: "Qty", show: true, right: true }, { key: "price", label: "Price", show: true, right: true }, { key: "discount", label: "Discount", show: view.showDiscount, right: true },
    { key: "taxable", label: "Taxable", show: view.showTax, right: true }, { key: "rate", label: "GST", show: view.showTax, right: true }, { key: "tax", label: "Tax", show: view.showTax, right: true },
    { key: "total", label: "Amount", show: true, right: true },
  ].filter((column) => column.show);

  return (
    <div className="sheet" data-table={style.table} data-dense={style.dense} style={brandStyle(brandColor)}>
      <div className="sheet-page">
        <header className="sheet-head" data-style={style.header}>
          <div className="min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element -- private image from the API */}
            {logoUrl && <img src={logoUrl} alt="" className={`object-contain ${style.header === "centered" ? "mx-auto" : "object-left"}`} style={{ maxWidth: "14.4em", maxHeight: "5.3em", marginBottom: "0.6em" }} />}
            <p className="sheet-name sheet-brand">{view.seller.name || <Blank>Your business</Blank>}</p>
            <div style={{ opacity: 0.85 }}><Lines lines={view.seller.lines} /></div>
          </div>
          <div className="shrink-0">
            <p className={`sheet-title sheet-brand ${style.header === "centered" ? "" : "text-right"}`}>{view.title}</p>
            {view.status && <p className={style.header === "centered" ? "font-semibold" : "text-right font-semibold"}>{STATUS[view.status]}</p>}
            <dl className="sheet-meta">
              {view.meta.map((row) => <div key={row.label} className="contents"><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
            </dl>
          </div>
        </header>

        <div style={{ marginTop: "1.6em" }}>
          <p className="sheet-muted">{view.customer.heading}</p>
          <p className="font-bold" style={{ fontSize: "1.2em" }}>{view.customer.name || <Blank>Customer name</Blank>}</p>
          <Lines lines={view.customer.lines} />
        </div>

        <table className="sheet-items" style={{ marginTop: "1.6em" }}>
          <thead><tr>{columns.map((column) => <th key={column.key} scope="col" className={column.right ? "r" : ""}>{column.label}</th>)}</tr></thead>
          <tbody>
            {view.rows.map((row) => (
              <tr key={row.serial}>
                {columns.map((column) => column.key === "name"
                  ? <td key="name" style={{ minWidth: "12em" }}><p className="font-semibold">{row.name || <Blank>Item name</Blank>}</p>{row.description && <p className="sheet-muted" style={{ fontSize: "0.89em" }}>{row.description}</p>}</td>
                  : <td key={column.key} className={column.right ? "r" : ""}>{row[column.key as keyof typeof row]}</td>)}
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex justify-between" style={{ marginTop: "1.2em", gap: "3em" }}>
          <div className="min-w-0" style={{ flex: "1 1 0" }}>
            <p className="sheet-muted">Amount in words</p>
            <p className="font-semibold">{view.words}</p>
          </div>
          <div style={{ width: "23.5em" }}>
            {view.totals.map((row) => <p key={row.label} className="flex justify-between" style={{ marginBottom: "0.35em" }}><span className="sheet-muted">{row.label}</span><span>{row.value}</span></p>)}
            <p className="sheet-total"><span>{view.grandTotal.label}</span><span>{view.grandTotal.value}</span></p>
          </div>
        </div>

        {view.taxSummary && (
          <div style={{ marginTop: "1.8em" }}>
            <p className="font-semibold">Tax summary</p>
            <table>
              <thead><tr>{view.taxSummary.columns.map((column, i) => <th key={column} scope="col" className={i ? "r" : ""} style={{ paddingInline: 0, borderBottomWidth: 1, borderColor: "var(--color-rule)", color: "var(--color-muted)", fontWeight: 400 }}>{column}</th>)}</tr></thead>
              <tbody>{view.taxSummary.rows.map((cells, r) => <tr key={r}>{cells.map((cell, i) => <td key={i} className={i ? "r" : ""} style={{ padding: "0.35em 0", borderBottom: 0 }}>{cell}</td>)}</tr>)}</tbody>
            </table>
          </div>
        )}
        {view.payment.length > 0 && (
          <div style={{ marginTop: "1.4em" }}>
            <p className="font-semibold">Pay to</p>
            <dl className="grid" style={{ gridTemplateColumns: "9em 1fr" }}>{view.payment.map((row) => <div key={row.label} className="contents"><dt className="sheet-muted">{row.label}</dt><dd>{row.value}</dd></div>)}</dl>
          </div>
        )}
        {view.sections.map((section) => (
          <div key={section.heading} style={{ marginTop: "1.2em" }}><p className="font-semibold">{section.heading}</p><p className="whitespace-pre-line">{section.body}</p></div>
        ))}
        {view.statements.length > 0 && <div className="sheet-muted" style={{ marginTop: "1.2em", fontSize: "0.89em" }}><Lines lines={view.statements} /></div>}
        <Signatory signatory={{ ...view.signatory, forName: view.signatory.forName || "your business" }} signatureUrl={signatureUrl} />
        <Footer watermark={watermark} />
        {watermark && <Watermark />}
      </div>
    </div>
  );
}

export function ReceiptSheet({ view, watermark = false }: { view: ReceiptView; watermark?: boolean }) {
  return (
    <div className="sheet" style={brandStyle()}>
      <div className="sheet-page" style={{ minHeight: "80cqw" }}>
        <header className="sheet-head" data-style="split">
          <div><p className="sheet-name">{view.seller.name || <Blank>Your business</Blank>}</p><Lines lines={view.seller.lines} /></div>
          <div className="text-right">
            <p className="sheet-title">Receipt</p>
            <dl className="sheet-meta"><dt>Receipt no.</dt><dd>{view.number}</dd><dt>Date</dt><dd>{view.date}</dd></dl>
          </div>
        </header>
        <div style={{ marginTop: "1.6em" }}>
          <p className="sheet-muted">Received from</p>
          <p className="font-bold" style={{ fontSize: "1.2em" }}>{view.customer.name || <Blank>Customer name</Blank>}</p>
          <Lines lines={view.customer.lines} />
        </div>
        <p style={{ marginTop: "0.7em", fontSize: "3em", fontWeight: 800, lineHeight: 1.1 }}>{view.amount}</p>
        <p className="font-semibold" style={{ marginTop: "0.5em" }}>{view.words}</p>
        <dl className="grid" style={{ marginTop: "1.6em", gridTemplateColumns: "13em 1fr", rowGap: "0.35em" }}>
          {view.rows.map((row) => <div key={row.label} className="contents"><dt className="sheet-muted">{row.label}</dt><dd>{row.value || "-"}</dd></div>)}
        </dl>
        {view.notes && <p className="whitespace-pre-line" style={{ marginTop: "1.4em" }}>{view.notes}</p>}
        <Signatory signatory={{ ...view.signatory, forName: view.signatory.forName || "your business" }} />
        <Footer watermark={watermark} />
        {watermark && <Watermark />}
      </div>
    </div>
  );
}
