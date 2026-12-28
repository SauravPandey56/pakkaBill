import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import path from "node:path";
import { Document, Font, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { ComponentProps, ReactNode } from "react";
import { brand } from "@/config/brand";
import { isCloudflareWorkers } from "@/lib/runtime";
import type { DocumentView, ReceiptView } from "@/modules/documents/view";
import { DEFAULT_BRAND_COLOR, readableOn, templateStyle } from "@/modules/documents/templates";

const FAMILY = "Anek";
const FONT_WEIGHTS = [
  { name: "400Regular", weight: 400 },
  { name: "600SemiBold", weight: 600 },
  { name: "800ExtraBold", weight: 800 },
] as const;

let fontsReady: Promise<void> | null = null;

function bytesToBase64(bytes: Uint8Array): string {
  // Chunk to avoid call-stack limits with String.fromCharCode on ~400 KB font files.
  const CHUNK = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

async function loadFontDataUrl(assets: Fetcher, name: string): Promise<string> {
  const response = await assets.fetch(new URL(`/fonts/AnekDevanagari_${name}.ttf`, "https://assets.local"));
  if (!response.ok) throw new Error(`Failed to load font AnekDevanagari_${name}.ttf (HTTP ${response.status})`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  return `data:font/ttf;base64,${bytesToBase64(bytes)}`;
}

// One family with Latin, Devanagari and the rupee sign.
// In Cloudflare Workers, load from the ASSETS binding as data URLs so no filesystem access is needed.
export function ensureFontsRegistered(): Promise<void> {
  if (fontsReady) return fontsReady;
  fontsReady = (async () => {
    if (isCloudflareWorkers()) {
      const { env } = await getCloudflareContext({ async: true });
      const assets = env.ASSETS;
      if (!assets) throw new Error("ASSETS binding is not configured for PDF fonts");
      const fonts = await Promise.all(
        FONT_WEIGHTS.map(async ({ name, weight }) => ({
          src: await loadFontDataUrl(assets, name),
          fontWeight: weight,
        })),
      );
      Font.register({ family: FAMILY, fonts });
      return;
    }
    const fontFile = (name: string) => path.join(process.cwd(), "src", "assets", "fonts", `AnekDevanagari_${name}.ttf`);
    Font.register({
      family: FAMILY,
      fonts: FONT_WEIGHTS.map(({ name, weight }) => ({ src: fontFile(name), fontWeight: weight })),
    });
  })().catch((error) => {
    fontsReady = null;
    throw error;
  });
  return fontsReady;
}

// Ordinary words stay whole. Only a run too long for a column is split.
Font.registerHyphenationCallback((word) => (word.length > 18 ? (word.match(/.{1,12}/gu) ?? [word]) : [word]));

const INK = "#1d2136";
const MUTED = "#565b70";
const RULE = "#cfd1da";

const s = StyleSheet.create({
  page: { fontFamily: FAMILY, fontSize: 9, color: INK, paddingTop: 44, paddingBottom: 62, paddingHorizontal: 40 },
  running: { position: "absolute", top: 20, left: 40, right: 40, flexDirection: "row", justifyContent: "space-between", color: MUTED, fontSize: 8 },
  footer: { position: "absolute", bottom: 24, left: 40, right: 40, borderTopWidth: 0.6, borderTopColor: RULE, paddingTop: 6, flexDirection: "row", justifyContent: "space-between", color: MUTED, fontSize: 7.5 },
  watermark: { position: "absolute", left: 0, right: 0, textAlign: "center", fontSize: 40, fontWeight: 800, color: INK, opacity: 0.09, transform: "rotate(-32deg)" },
  title: { fontSize: 20, fontWeight: 800 },
  name: { fontSize: 13, fontWeight: 800 },
  muted: { color: MUTED },
  strong: { fontWeight: 600 },
  row: { flexDirection: "row" },
  logo: { maxWidth: 130, maxHeight: 48, objectFit: "contain", marginBottom: 6 },
});

export interface PdfOptions {
  templateKey: string;
  /** Decided by the server from the subscription. Never read from the request. */
  watermark: boolean;
  brandColor?: string | null;
  logo?: Uint8Array | null;
  signature?: Uint8Array | null;
  /** One marked page set per label. Without labels there is a single unmarked copy. */
  copies?: readonly string[];
}

const image = (bytes: Uint8Array) => ({ data: Buffer.from(bytes), format: "png" as const });

/**
 * Body text. Anek's natural line is tall, so single lines are pulled together with margins.
 * lineHeight is not an option: react-pdf multiplies it by the font size again whenever it lays
 * out a page with render() nodes, which pushes page numbers and content off the page.
 */
function T({ style, ...rest }: { style?: ComponentProps<typeof View>["style"]; minPresenceAhead?: number; children?: ReactNode }) {
  return <Text style={[{ marginTop: -1.6, marginBottom: -1.6 }, ...[style ?? {}].flat()]} {...rest} />;
}

/** Drawn last on every page so filled cells cannot cover it. */
function Watermark() {
  return [150, 390, 630].map((top) => (
    <Text key={top} fixed style={[s.watermark, { top }]}>{`Made with ${brand.name} Free`}</Text>
  ));
}

function Frame({ running, watermark, children }: { running: string; watermark: boolean; children: ReactNode }) {
  return (
    <Page size="A4" style={s.page}>
      <View fixed style={s.running}
        render={({ subPageNumber }) => (subPageNumber > 1 ? <Text>{`${running}, continued`}</Text> : null)} />
      {children}
      <View fixed style={s.footer}>
        <Text>{watermark ? `Created with ${brand.name}, free plan` : "Computer-generated document"}</Text>
        <Text render={({ subPageNumber, subPageTotalPages }) => `Page ${subPageNumber} of ${subPageTotalPages}`} />
      </View>
      {watermark && <Watermark />}
    </Page>
  );
}

function Signature({ view, signature }: { view: { signatory: DocumentView["signatory"] }; signature?: Uint8Array | null }) {
  return (
    <View wrap={false} style={{ width: 190, marginLeft: "auto", marginTop: 18, textAlign: "right" }}>
      <T>{`For ${view.signatory.forName}`}</T>
      {/* eslint-disable-next-line jsx-a11y/alt-text -- PDF image, not HTML */}
      {signature ? <Image src={image(signature)} style={{ height: 38, objectFit: "contain", objectPosition: "right", marginVertical: 4 }} /> : <View style={{ height: 34 }} />}
      <T style={s.strong}>{view.signatory.name || " "}</T>
      <T style={s.muted}>Authorised signatory</T>
    </View>
  );
}

function Header({ view, options, copyLabel }: { view: DocumentView; options: PdfOptions; copyLabel: string | null }) {
  const { header } = templateStyle(options.templateKey);
  const color = options.brandColor || DEFAULT_BRAND_COLOR;
  // eslint-disable-next-line jsx-a11y/alt-text -- PDF image, not HTML
  const logo = options.logo ? <Image src={image(options.logo)} style={s.logo} /> : null;
  const meta = view.meta.map((row) => (
    <View key={row.label} style={[s.row, { justifyContent: "flex-end", marginTop: 1 }]}>
      <T style={{ opacity: 0.75, marginRight: 6 }}>{row.label}</T>
      <T style={[s.strong, { maxWidth: 170 }]}>{row.value}</T>
    </View>
  ));
  const label = [copyLabel, view.status && { DRAFT: "Draft", PAID: "Paid", CANCELLED: "Cancelled" }[view.status]].filter(Boolean).join(", ");
  const seller = (align: "left" | "center") => (
    <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, paddingRight: align === "left" ? 24 : 0, alignItems: align === "center" ? "center" : "flex-start" }}>
      {logo}
      <T style={[s.name, { color: header === "band" ? readableOn(color) : color, textAlign: align }]}>{view.seller.name}</T>
      {view.seller.lines.map((line, i) => <T key={i} style={{ textAlign: align, opacity: 0.85 }}>{line}</T>)}
    </View>
  );

  if (header === "centered") {
    return (
      <View>
        {seller("center")}
        <View style={[s.row, { justifyContent: "space-between", alignItems: "flex-end", marginTop: 14, paddingTop: 10, borderTopWidth: 1.5, borderTopColor: color }]}>
          <View><T style={[s.title, { color }]}>{view.title}</T>{label ? <T style={s.muted}>{label}</T> : null}</View>
          <View>{meta}</View>
        </View>
      </View>
    );
  }
  const band = header === "band";
  return (
    <View style={[s.row, band ? { backgroundColor: color, color: readableOn(color), marginHorizontal: -40, marginTop: -44, paddingHorizontal: 40, paddingTop: 34, paddingBottom: 20 } : { paddingBottom: 14, borderBottomWidth: 1.5, borderBottomColor: color }]}>
      {seller("left")}
      <View style={{ alignItems: "flex-end" }}>
        <T style={[s.title, band ? {} : { color }]}>{view.title}</T>
        {label ? <T style={{ opacity: 0.75 }}>{label}</T> : null}
        <View style={{ marginTop: 6 }}>{meta}</View>
      </View>
    </View>
  );
}

interface Column { key: string; label: string; width: number; align?: "right"; grow?: boolean }

function columnsFor(view: DocumentView): Column[] {
  return [
    { key: "serial", label: "#", width: 20 },
    { key: "name", label: "Item", width: 0, grow: true },
    ...(view.showHsn ? [{ key: "hsn", label: "HSN/SAC", width: 50 }] : []),
    { key: "quantity", label: "Qty", width: 48, align: "right" as const },
    { key: "price", label: "Price", width: 58, align: "right" as const },
    ...(view.showDiscount ? [{ key: "discount", label: "Discount", width: 52, align: "right" as const }] : []),
    ...(view.showTax ? [
      { key: "taxable", label: "Taxable", width: 60, align: "right" as const },
      { key: "rate", label: "GST", width: 42, align: "right" as const },
      { key: "tax", label: "Tax", width: 52, align: "right" as const },
    ] : []),
    { key: "total", label: "Amount", width: 66, align: "right" as const },
  ];
}

function ItemsTable({ view, options }: { view: DocumentView; options: PdfOptions }) {
  const { table, dense } = templateStyle(options.templateKey);
  const color = options.brandColor || DEFAULT_BRAND_COLOR;
  const grid = table === "grid";
  const columns = columnsFor(view);
  const cell = (column: Column, last: boolean) => ({
    ...(column.grow ? { flexGrow: 1, flexShrink: 1, flexBasis: 0 } : { width: column.width }),
    paddingHorizontal: 4,
    paddingVertical: dense ? 2.5 : 5,
    textAlign: column.align ?? ("left" as const),
    ...(grid && { marginTop: 0, marginBottom: 0 }),
    ...(grid && !last && { borderRightWidth: 0.6, borderRightColor: RULE }),
  });
  return (
    <View style={[{ marginTop: 14 }, grid ? { borderWidth: 0.6, borderColor: RULE } : {}]}>
      <View fixed style={[s.row, s.strong, { borderBottomWidth: 1, borderBottomColor: color, color }]}>
        {columns.map((column, i) => <T key={column.key} style={cell(column, i === columns.length - 1)}>{column.label}</T>)}
      </View>
      {view.rows.map((row) => (
        <View key={row.serial} wrap={false} style={[s.row, { borderBottomWidth: 0.6, borderBottomColor: RULE }]}>
          {columns.map((column, i) => column.key === "name" ? (
            <View key="name" style={cell(column, false)}>
              <T style={s.strong}>{row.name}</T>
              {row.description ? <T style={[s.muted, { fontSize: 8 }]}>{row.description}</T> : null}
            </View>
          ) : <T key={column.key} style={cell(column, i === columns.length - 1)}>{row[column.key as keyof typeof row]}</T>)}
        </View>
      ))}
    </View>
  );
}

function LinePage({ view, options, copyLabel }: { view: DocumentView; options: PdfOptions; copyLabel: string | null }) {
  const color = options.brandColor || DEFAULT_BRAND_COLOR;
  return (
    <Frame running={`${view.title} ${view.meta[0]?.value ?? ""}, ${view.seller.name}`} watermark={options.watermark}>
      <Header view={view} options={options} copyLabel={copyLabel} />
      <View wrap={false} style={{ marginTop: 14 }}>
        <T style={s.muted}>{view.customer.heading}</T>
        <T style={[s.strong, { fontSize: 11 }]}>{view.customer.name}</T>
        {view.customer.lines.map((line, i) => <T key={i}>{line}</T>)}
      </View>
      <ItemsTable view={view} options={options} />
      <View wrap={false} style={[s.row, { marginTop: 10 }]}>
        <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 0, paddingRight: 24 }}>
          <T style={s.muted}>Amount in words</T>
          <T style={s.strong}>{view.words}</T>
        </View>
        <View style={{ width: 210 }}>
          {view.totals.map((row) => (
            <View key={row.label} style={[s.row, { justifyContent: "space-between", paddingVertical: 1.5 }]}>
              <T style={s.muted}>{row.label}</T><T>{row.value}</T>
            </View>
          ))}
          <View style={[s.row, { justifyContent: "space-between", marginTop: 4, paddingTop: 5, borderTopWidth: 1.5, borderTopColor: color, fontSize: 13, fontWeight: 800 }]}>
            <T>{view.grandTotal.label}</T><T>{view.grandTotal.value}</T>
          </View>
        </View>
      </View>
      {view.taxSummary && (
        <View style={{ marginTop: 14 }}>
          <View wrap={false}>
            <T style={[s.strong, { marginBottom: 3 }]}>Tax summary</T>
            <View style={[s.row, s.muted, { borderBottomWidth: 0.6, borderBottomColor: RULE, paddingBottom: 2 }]}>
              {view.taxSummary.columns.map((label, i) => <T key={label} style={{ flexGrow: 1, flexBasis: 0, textAlign: i ? "right" : "left" }}>{label}</T>)}
            </View>
          </View>
          {view.taxSummary.rows.map((cells, r) => (
            <View key={r} wrap={false} style={[s.row, { paddingVertical: 2 }]}>
              {cells.map((value, i) => <T key={i} style={{ flexGrow: 1, flexBasis: 0, textAlign: i ? "right" : "left" }}>{value}</T>)}
            </View>
          ))}
        </View>
      )}
      {view.payment.length > 0 && (
        <View wrap={false} style={{ marginTop: 14 }}>
          <T style={s.strong}>Pay to</T>
          {view.payment.map((row) => (
            <View key={row.label} style={s.row}><T style={[s.muted, { width: 74 }]}>{row.label}</T><T style={{ flexShrink: 1 }}>{row.value}</T></View>
          ))}
        </View>
      )}
      {view.sections.map((section) => (
        <View key={section.heading} style={{ marginTop: 10 }}>
          <T style={s.strong} minPresenceAhead={14}>{section.heading}</T>
          <T>{section.body}</T>
        </View>
      ))}
      {view.statements.length > 0 && (
        <View style={[s.muted, { marginTop: 10, fontSize: 8 }]}>{view.statements.map((line) => <T key={line}>{line}</T>)}</View>
      )}
      <Signature view={view} signature={options.signature} />
    </Frame>
  );
}

export async function renderLineDocument(view: DocumentView, options: PdfOptions): Promise<Buffer> {
  await ensureFontsRegistered();
  return renderToBuffer(
    <Document title={`${view.title} ${view.meta[0]?.value ?? ""}`} author={view.seller.name} creator={brand.name} producer={brand.name}>
      {(options.copies ?? [null]).map((label) => <LinePage key={label} view={view} options={options} copyLabel={label} />)}
    </Document>,
  );
}

export async function renderReceipt(view: ReceiptView, options: Pick<PdfOptions, "watermark" | "brandColor" | "logo" | "signature">): Promise<Buffer> {
  await ensureFontsRegistered();
  const color = options.brandColor || DEFAULT_BRAND_COLOR;
  return renderToBuffer(
    <Document title={`Receipt ${view.number}`} author={view.seller.name} creator={brand.name} producer={brand.name}>
      <Frame running={`Receipt ${view.number}, ${view.seller.name}`} watermark={options.watermark}>
        <View style={[s.row, { justifyContent: "space-between", paddingBottom: 14, borderBottomWidth: 1.5, borderBottomColor: color }]}>
          <View style={{ flexShrink: 1, paddingRight: 24 }}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- PDF image, not HTML */}
            {options.logo ? <Image src={image(options.logo)} style={s.logo} /> : null}
            <T style={[s.name, { color }]}>{view.seller.name}</T>
            {view.seller.lines.map((line, i) => <T key={i}>{line}</T>)}
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <T style={[s.title, { color }]}>Payment Receipt</T>
            <T style={{ marginTop: 6 }}>{`Receipt no. ${view.number}`}</T>
            <T>{view.date}</T>
          </View>
        </View>
        <View style={{ marginTop: 22, padding: 18, borderWidth: 0.8, borderColor: RULE }}>
          <T style={s.muted}>Amount received</T>
          <T style={{ fontSize: 26, fontWeight: 800 }}>{view.amount}</T>
          <T>{view.words}</T>
        </View>
        <View style={{ marginTop: 18 }}>
          <T style={s.muted}>Received from</T>
          <T style={[s.strong, { fontSize: 11 }]}>{view.customer.name}</T>
          {view.customer.lines.map((line, i) => <T key={i}>{line}</T>)}
        </View>
        <View style={{ marginTop: 14 }}>
          {view.rows.map((row) => (
            <View key={row.label} style={[s.row, { paddingVertical: 5, borderBottomWidth: 0.6, borderBottomColor: RULE }]}>
              <T style={[s.muted, { width: 130 }]}>{row.label}</T><T style={[s.strong, { flexShrink: 1 }]}>{row.value}</T>
            </View>
          ))}
        </View>
        {view.notes ? <T style={{ marginTop: 14 }}>{view.notes}</T> : null}
        <Signature view={view} signature={options.signature} />
      </Frame>
    </Document>,
  );
}
