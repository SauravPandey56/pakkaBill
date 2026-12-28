/// <reference path="./pdfkit.d.ts" />
import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import path from "node:path";
import PDFDocument from "pdfkit";
import type { PDFKitDocument } from "pdfkit";
import { brand } from "@/config/brand";
import { isCloudflareWorkers } from "@/lib/runtime";
import { DEFAULT_BRAND_COLOR, readableOn, templateStyle } from "@/modules/documents/templates";
import type { DocumentView, ReceiptView } from "@/modules/documents/view";
import type { PdfOptions } from "./document";

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN_X = 40;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const TOP_Y = 44;
const BOTTOM_LIMIT = PAGE_H - 62;
const RUNNING_Y = 20;
const FOOTER_Y = PAGE_H - 30;

const INK = "#1d2136";
const MUTED = "#565b70";
const RULE = "#cfd1da";

const FONT_REGULAR = "Anek-400";
const FONT_SEMIBOLD = "Anek-600";
const FONT_EXTRABOLD = "Anek-800";

const FONT_FILES = [
  { key: FONT_REGULAR, name: "400Regular" },
  { key: FONT_SEMIBOLD, name: "600SemiBold" },
  { key: FONT_EXTRABOLD, name: "800ExtraBold" },
] as const;

type FontSet = Record<(typeof FONT_FILES)[number]["key"], Uint8Array>;
let cachedFonts: Promise<FontSet> | null = null;

async function loadFonts(): Promise<FontSet> {
  if (cachedFonts) return cachedFonts;
  cachedFonts = (async () => {
    if (isCloudflareWorkers()) {
      const { env } = await getCloudflareContext({ async: true });
      const assets = env.ASSETS;
      if (!assets) throw new Error("ASSETS binding is not configured for PDF fonts");
      const entries = await Promise.all(
        FONT_FILES.map(async ({ key, name }) => {
          const response = await assets.fetch(new URL(`/fonts/AnekDevanagari_${name}.ttf`, "https://assets.local"));
          if (!response.ok) throw new Error(`Failed to load font AnekDevanagari_${name}.ttf (HTTP ${response.status})`);
          return [key, new Uint8Array(await response.arrayBuffer())] as const;
        }),
      );
      return Object.fromEntries(entries) as FontSet;
    }
    const { readFile } = await import("node:fs/promises");
    const entries = await Promise.all(
      FONT_FILES.map(async ({ key, name }) => {
        const bytes = await readFile(path.join(process.cwd(), "src", "assets", "fonts", `AnekDevanagari_${name}.ttf`));
        return [key, new Uint8Array(bytes)] as const;
      }),
    );
    return Object.fromEntries(entries) as FontSet;
  })().catch((error) => {
    cachedFonts = null;
    throw error;
  });
  return cachedFonts;
}

/** Break unbroken strings longer than 18 characters so narrow table cells never overflow. */
function wrapLongWords(text: string): string {
  return text.replace(/\S{19,}/gu, (word) => (word.match(/.{1,12}/gu) ?? [word]).join("\u200b"));
}

/** Anek Devanagari has tall natural line metrics (~1.71× fontSize); pull lines together to match document.tsx density. */
const LINE_H = (size: number) => size * 1.18;

function wrappedHeight(doc: PDFKitDocument, safeText: string, width: number, font: string, size: number): { lines: number; height: number; lineGap: number } {
  doc.font(font).fontSize(size);
  const naturalLine = doc.heightOfString("A", { width: 10_000 }) || size * 1.7;
  const rawH = doc.heightOfString(safeText, { width });
  const lines = Math.max(1, Math.round(rawH / naturalLine));
  const lineGap = LINE_H(size) - naturalLine;
  return { lines, height: lines * LINE_H(size), lineGap };
}

function drawText(
  doc: PDFKitDocument,
  text: string,
  x: number,
  y: number,
  opts: { font?: string; size?: number; color?: string; opacity?: number; width?: number; align?: "left" | "center" | "right"; lineBreak?: boolean } = {},
): number {
  const font = opts.font ?? FONT_REGULAR;
  const size = opts.size ?? 9;
  const safe = wrapLongWords(text);
  const lineBreak = opts.lineBreak ?? opts.width !== undefined;
  doc.save();
  doc.font(font).fontSize(size).fillColor(opts.color ?? INK);
  if (opts.opacity !== undefined) doc.fillOpacity(opts.opacity);
  const metrics = lineBreak && opts.width !== undefined ? wrappedHeight(doc, safe, opts.width, font, size) : { lines: 1, height: LINE_H(size), lineGap: 0 };
  doc.text(safe, x, y, { width: opts.width, align: opts.align, lineBreak, lineGap: metrics.lines > 1 ? metrics.lineGap : 0 });
  doc.restore();
  return metrics.height;
}

function measureHeight(
  doc: PDFKitDocument,
  text: string,
  width: number,
  font = FONT_REGULAR,
  size = 9,
): number {
  return wrappedHeight(doc, wrapLongWords(text), width, font, size).height;
}

function hRule(doc: PDFKitDocument, x1: number, x2: number, y: number, color = RULE, width = 0.6): void {
  doc.save().strokeColor(color).lineWidth(width).moveTo(x1, y).lineTo(x2, y).stroke().restore();
}

function vRule(doc: PDFKitDocument, x: number, y1: number, y2: number, color = RULE, width = 0.6): void {
  doc.save().strokeColor(color).lineWidth(width).moveTo(x, y1).lineTo(x, y2).stroke().restore();
}

function boxBorder(doc: PDFKitDocument, x: number, y: number, w: number, h: number, color = RULE, width = 0.6): void {
  doc.save().strokeColor(color).lineWidth(width).rect(x, y, w, h).stroke().restore();
}

function fillRect(doc: PDFKitDocument, x: number, y: number, w: number, h: number, color: string): void {
  doc.save().fillColor(color).rect(x, y, w, h).fill().restore();
}

function createPdf(fonts: FontSet, title: string, author: string): { doc: PDFKitDocument; finish: () => Promise<Buffer> } {
  const regularBuf = Buffer.from(fonts[FONT_REGULAR]);
  const doc = new PDFDocument({
    size: "A4",
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
    autoFirstPage: false,
    bufferPages: true,
    // Pass the TTF buffer directly so pdfkit never attempts to resolve standard "Helvetica" in Workers.
    font: regularBuf,
    info: { Title: title, Author: author, Creator: brand.name, Producer: brand.name },
  });
  doc.registerFont(FONT_REGULAR, regularBuf);
  doc.registerFont(FONT_SEMIBOLD, Buffer.from(fonts[FONT_SEMIBOLD]));
  doc.registerFont(FONT_EXTRABOLD, Buffer.from(fonts[FONT_EXTRABOLD]));

  const chunks: Uint8Array[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  return {
    doc,
    finish: () => {
      doc.end();
      return done;
    },
  };
}

interface CopyPageRange {
  start: number;
  count: number;
  running: string;
  watermark: boolean;
}

function decorateCopyPages(doc: PDFKitDocument, range: CopyPageRange): void {
  const footerLeft = range.watermark ? `Created with ${brand.name}, free plan` : "Computer-generated document";
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const pageNum = i + 1;
    if (pageNum > 1) {
      drawText(doc, `${range.running}, continued`, MARGIN_X, RUNNING_Y, { font: FONT_REGULAR, size: 8, color: MUTED, width: CONTENT_W, lineBreak: false });
    }
    const ruleY = FOOTER_Y - 6;
    hRule(doc, MARGIN_X, PAGE_W - MARGIN_X, ruleY, RULE, 0.6);
    drawText(doc, footerLeft, MARGIN_X, FOOTER_Y, { font: FONT_REGULAR, size: 7.5, color: MUTED, width: CONTENT_W * 0.65, lineBreak: false });
    drawText(doc, `Page ${pageNum} of ${range.count}`, MARGIN_X + CONTENT_W * 0.65, FOOTER_Y, {
      font: FONT_REGULAR,
      size: 7.5,
      color: MUTED,
      width: CONTENT_W * 0.35,
      align: "right",
      lineBreak: false,
    });
    if (range.watermark) {
      for (const top of [150, 390, 630]) {
        doc.save();
        doc.font(FONT_EXTRABOLD).fontSize(40).fillColor(INK).fillOpacity(0.09);
        doc.rotate(-32, { origin: [PAGE_W / 2, top + 20] });
        doc.text(`Made with ${brand.name} Free`, 0, top, { width: PAGE_W, align: "center", lineBreak: false });
        doc.restore();
      }
    }
  }
}

function startPage(doc: PDFKitDocument): number {
  doc.addPage({ size: "A4", margins: { top: 0, bottom: 0, left: 0, right: 0 } });
  return TOP_Y;
}

function drawLogo(doc: PDFKitDocument, logo: Uint8Array, x: number, y: number, align: "left" | "center"): number {
  const maxW = 130;
  const maxH = 48;
  try {
    doc.image(Buffer.from(logo), align === "center" ? x - maxW / 2 : x, y, {
      fit: [maxW, maxH],
      align,
      valign: "center",
    });
    return maxH + 6;
  } catch {
    return 0;
  }
}

function measureMetaHeight(doc: PDFKitDocument, meta: DocumentView["meta"]): number {
  let h = 0;
  for (const row of meta) {
    h += Math.max(LINE_H(9), measureHeight(doc, row.value, 170, FONT_SEMIBOLD, 9)) + 1;
  }
  return h;
}

function drawMetaBlock(doc: PDFKitDocument, meta: DocumentView["meta"], rightX: number, y: number, color: string): number {
  let cy = y;
  for (const row of meta) {
    const valW = 170;
    const labelW = 90;
    const valTextW = Math.min(valW, doc.font(FONT_SEMIBOLD).fontSize(9).widthOfString(wrapLongWords(row.value)) + 2);
    const actualValW = Math.max(valTextW, 10);
    const h = Math.max(
      LINE_H(9),
      measureHeight(doc, row.value, valW, FONT_SEMIBOLD, 9),
    );
    drawText(doc, row.label, rightX - actualValW - 6 - labelW, cy, {
      font: FONT_REGULAR,
      size: 9,
      color,
      opacity: 0.75,
      width: labelW,
      align: "right",
    });
    drawText(doc, row.value, rightX - valW, cy, {
      font: FONT_SEMIBOLD,
      size: 9,
      color,
      width: valW,
      align: "right",
    });
    cy += h + 1;
  }
  return cy - y;
}

function drawHeader(doc: PDFKitDocument, view: DocumentView, options: PdfOptions, copyLabel: string | null): number {
  const { header } = templateStyle(options.templateKey);
  const color = options.brandColor || DEFAULT_BRAND_COLOR;
  const label = [copyLabel, view.status && { DRAFT: "Draft", PAID: "Paid", CANCELLED: "Cancelled" }[view.status]]
    .filter(Boolean)
    .join(", ");

  if (header === "centered") {
    let y = TOP_Y;
    if (options.logo) {
      y += drawLogo(doc, options.logo, PAGE_W / 2, y, "center");
    }
    y += drawText(doc, view.seller.name, MARGIN_X, y, { font: FONT_EXTRABOLD, size: 13, color, width: CONTENT_W, align: "center" });
    for (const line of view.seller.lines) {
      y += drawText(doc, line, MARGIN_X, y, { font: FONT_REGULAR, size: 9, color: INK, opacity: 0.85, width: CONTENT_W, align: "center" });
    }
    y += 14;
    hRule(doc, MARGIN_X, PAGE_W - MARGIN_X, y, color, 1.5);
    y += 10;
    const leftH = drawText(doc, view.title, MARGIN_X, y, { font: FONT_EXTRABOLD, size: 20, color, width: CONTENT_W * 0.55 })
      + (label ? drawText(doc, label, MARGIN_X, y + LINE_H(20), { font: FONT_REGULAR, size: 9, color: MUTED, width: CONTENT_W * 0.55 }) : 0);
    const rightH = drawMetaBlock(doc, view.meta, PAGE_W - MARGIN_X, y, INK);
    return y + Math.max(leftH, rightH);
  }

  const band = header === "band";
  const fg = band ? readableOn(color) : INK;
  const titleColor = band ? fg : color;
  const sellerW = CONTENT_W * 0.52;
  const rightW = CONTENT_W * 0.45;
  const startY = band ? 34 : TOP_Y;

  // Measure both columns so a band background covers the exact header height.
  let sellerH = options.logo ? 54 : 0;
  sellerH += measureHeight(doc, view.seller.name, sellerW - 12, FONT_EXTRABOLD, 13);
  for (const line of view.seller.lines) {
    sellerH += measureHeight(doc, line, sellerW - 12, FONT_REGULAR, 9);
  }
  const rightH = LINE_H(20) + (label ? LINE_H(9) : 0) + 6 + measureMetaHeight(doc, view.meta);
  const blockH = Math.max(sellerH, rightH);

  if (band) {
    fillRect(doc, 0, 0, PAGE_W, startY + blockH + 20, color);
  }

  let sy = startY;
  if (options.logo) {
    sy += drawLogo(doc, options.logo, MARGIN_X, sy, "left");
  }
  sy += drawText(doc, view.seller.name, MARGIN_X, sy, { font: FONT_EXTRABOLD, size: 13, color: titleColor, width: sellerW - 12 });
  for (const line of view.seller.lines) {
    sy += drawText(doc, line, MARGIN_X, sy, { font: FONT_REGULAR, size: 9, color: fg, opacity: 0.85, width: sellerW - 12 });
  }

  let ry = startY;
  ry += drawText(doc, view.title, PAGE_W - MARGIN_X - rightW, ry, { font: FONT_EXTRABOLD, size: 20, color: titleColor, width: rightW, align: "right" });
  if (label) {
    ry += drawText(doc, label, PAGE_W - MARGIN_X - rightW, ry, { font: FONT_REGULAR, size: 9, color: fg, opacity: 0.75, width: rightW, align: "right" });
  }
  ry += 6;
  drawMetaBlock(doc, view.meta, PAGE_W - MARGIN_X, ry, fg);

  const endY = startY + blockH;
  if (band) return endY + 20;
  hRule(doc, MARGIN_X, PAGE_W - MARGIN_X, endY + 14, color, 1.5);
  return endY + 14;
}

interface Column {
  key: string;
  label: string;
  width: number;
  align?: "right";
  grow?: boolean;
}

function columnsFor(view: DocumentView): Column[] {
  const fixed: Column[] = [
    { key: "serial", label: "#", width: 20 },
    ...(view.showHsn ? [{ key: "hsn", label: "HSN/SAC", width: 50 }] : []),
    { key: "quantity", label: "Qty", width: 48, align: "right" as const },
    { key: "price", label: "Price", width: 58, align: "right" as const },
    ...(view.showDiscount ? [{ key: "discount", label: "Discount", width: 52, align: "right" as const }] : []),
    ...(view.showTax
      ? [
          { key: "taxable", label: "Taxable", width: 60, align: "right" as const },
          { key: "rate", label: "GST", width: 42, align: "right" as const },
          { key: "tax", label: "Tax", width: 52, align: "right" as const },
        ]
      : []),
    { key: "total", label: "Amount", width: 66, align: "right" as const },
  ];
  const fixedSum = fixed.reduce((sum, c) => sum + c.width, 0);
  const nameWidth = Math.max(80, CONTENT_W - fixedSum);
  return [fixed[0]!, { key: "name", label: "Item", width: nameWidth, grow: true }, ...fixed.slice(1)];
}

function drawTableHeader(
  doc: PDFKitDocument,
  columns: Column[],
  y: number,
  color: string,
  padY: number,
  grid: boolean,
): number {
  const h = LINE_H(9) + padY * 2;
  let x = MARGIN_X;
  for (let i = 0; i < columns.length; i++) {
    const col = columns[i]!;
    drawText(doc, col.label, x + 4, y + padY, {
      font: FONT_SEMIBOLD,
      size: 9,
      color,
      width: col.width - 8,
      align: col.align ?? "left",
    });
    if (grid && i < columns.length - 1) vRule(doc, x + col.width, y, y + h, RULE, 0.6);
    x += col.width;
  }
  if (grid) {
    boxBorder(doc, MARGIN_X, y, CONTENT_W, h, RULE, 0.6);
  }
  hRule(doc, MARGIN_X, PAGE_W - MARGIN_X, y + h, color, 1);
  return y + h;
}

function drawSignature(
  doc: PDFKitDocument,
  signatory: DocumentView["signatory"],
  signature: Uint8Array | null | undefined,
  y: number,
): number {
  const blockW = 190;
  const x = PAGE_W - MARGIN_X - blockW;
  const needed = LINE_H(9) + (signature ? 46 : 34) + LINE_H(9) * 2 + 8;
  let cy = y + 18;
  if (cy + needed > BOTTOM_LIMIT) {
    cy = startPage(doc);
  }
  cy += drawText(doc, `For ${signatory.forName}`, x, cy, { font: FONT_REGULAR, size: 9, color: INK, width: blockW, align: "right" });
  if (signature) {
    try {
      doc.image(Buffer.from(signature), x, cy + 4, { fit: [blockW, 38], align: "right", valign: "center" });
    } catch {
      // Ignore unreadable optional signature image bytes rather than failing the invoice download.
    }
    cy += 46;
  } else {
    cy += 34;
  }
  cy += drawText(doc, signatory.name || " ", x, cy, { font: FONT_SEMIBOLD, size: 9, color: INK, width: blockW, align: "right" });
  cy += drawText(doc, "Authorised signatory", x, cy, { font: FONT_REGULAR, size: 9, color: MUTED, width: blockW, align: "right" });
  return cy;
}

function renderCopy(doc: PDFKitDocument, view: DocumentView, options: PdfOptions, copyLabel: string | null): CopyPageRange {
  const start = doc.bufferedPageRange().count;
  const { table, dense } = templateStyle(options.templateKey);
  const color = options.brandColor || DEFAULT_BRAND_COLOR;
  const grid = table === "grid";
  const padY = dense ? 2.5 : 5;

  let y = startPage(doc);
  y = drawHeader(doc, view, options, copyLabel);

  // Customer block
  y += 14;
  let custH = LINE_H(9) + measureHeight(doc, view.customer.name, CONTENT_W, FONT_SEMIBOLD, 11);
  for (const line of view.customer.lines) custH += measureHeight(doc, line, CONTENT_W, FONT_REGULAR, 9);
  if (y + custH > BOTTOM_LIMIT) y = startPage(doc);
  y += drawText(doc, view.customer.heading, MARGIN_X, y, { font: FONT_REGULAR, size: 9, color: MUTED, width: CONTENT_W });
  y += drawText(doc, view.customer.name, MARGIN_X, y, { font: FONT_SEMIBOLD, size: 11, color: INK, width: CONTENT_W });
  for (const line of view.customer.lines) {
    y += drawText(doc, line, MARGIN_X, y, { font: FONT_REGULAR, size: 9, color: INK, width: CONTENT_W });
  }

  // Items table
  const columns = columnsFor(view);
  y += 14;
  if (y + LINE_H(9) * 2 + padY * 4 > BOTTOM_LIMIT) y = startPage(doc);
  y = drawTableHeader(doc, columns, y, color, padY, grid);

  for (const row of view.rows) {
    let rowH = LINE_H(9);
    for (const col of columns) {
      const innerW = col.width - 8;
      if (col.key === "name") {
        const nameH = measureHeight(doc, row.name, innerW, FONT_SEMIBOLD, 9);
        const descH = row.description ? measureHeight(doc, row.description, innerW, FONT_REGULAR, 8) : 0;
        rowH = Math.max(rowH, nameH + descH);
      } else {
        rowH = Math.max(rowH, measureHeight(doc, row[col.key as keyof typeof row], innerW, FONT_REGULAR, 9));
      }
    }
    rowH += padY * 2;
    if (y + rowH > BOTTOM_LIMIT) {
      y = startPage(doc);
      y = drawTableHeader(doc, columns, y, color, padY, grid);
    }
    let x = MARGIN_X;
    for (let i = 0; i < columns.length; i++) {
      const col = columns[i]!;
      if (col.key === "name") {
        const ny = y + padY;
        const nh = drawText(doc, row.name, x + 4, ny, { font: FONT_SEMIBOLD, size: 9, color: INK, width: col.width - 8 });
        if (row.description) {
          drawText(doc, row.description, x + 4, ny + nh, { font: FONT_REGULAR, size: 8, color: MUTED, width: col.width - 8 });
        }
      } else {
        drawText(doc, row[col.key as keyof typeof row], x + 4, y + padY, {
          font: FONT_REGULAR,
          size: 9,
          color: INK,
          width: col.width - 8,
          align: col.align ?? "left",
        });
      }
      if (grid && i < columns.length - 1) vRule(doc, x + col.width, y, y + rowH, RULE, 0.6);
      x += col.width;
    }
    if (grid) {
      vRule(doc, MARGIN_X, y, y + rowH, RULE, 0.6);
      vRule(doc, PAGE_W - MARGIN_X, y, y + rowH, RULE, 0.6);
    }
    hRule(doc, MARGIN_X, PAGE_W - MARGIN_X, y + rowH, RULE, 0.6);
    y += rowH;
  }

  // Words + Totals block
  const totalsW = 210;
  const wordsW = CONTENT_W - totalsW - 24;
  const wordsH = LINE_H(9) + measureHeight(doc, view.words, wordsW, FONT_SEMIBOLD, 9);
  const totalsH = view.totals.length * (LINE_H(9) + 3) + 10 + LINE_H(13);
  const summaryH = Math.max(wordsH, totalsH);
  y += 10;
  if (y + summaryH > BOTTOM_LIMIT) y = startPage(doc);

  const wy = y + drawText(doc, "Amount in words", MARGIN_X, y, { font: FONT_REGULAR, size: 9, color: MUTED, width: wordsW });
  drawText(doc, view.words, MARGIN_X, wy, { font: FONT_SEMIBOLD, size: 9, color: INK, width: wordsW });

  const tx = PAGE_W - MARGIN_X - totalsW;
  let ty = y;
  for (const row of view.totals) {
    drawText(doc, row.label, tx, ty, { font: FONT_REGULAR, size: 9, color: MUTED, width: totalsW * 0.55 });
    drawText(doc, row.value, tx + totalsW * 0.55, ty, { font: FONT_REGULAR, size: 9, color: INK, width: totalsW * 0.45, align: "right" });
    ty += LINE_H(9) + 3;
  }
  ty += 4;
  hRule(doc, tx, tx + totalsW, ty, color, 1.5);
  ty += 5;
  drawText(doc, view.grandTotal.label, tx, ty, { font: FONT_EXTRABOLD, size: 13, color: INK, width: totalsW * 0.5 });
  drawText(doc, view.grandTotal.value, tx + totalsW * 0.5, ty, { font: FONT_EXTRABOLD, size: 13, color: INK, width: totalsW * 0.5, align: "right" });
  y += summaryH;

  // Tax summary table
  if (view.taxSummary) {
    const colCount = view.taxSummary.columns.length;
    const colW = CONTENT_W / colCount;
    const drawTaxHeader = (hy: number) => {
      let cy = hy + drawText(doc, "Tax summary", MARGIN_X, hy, { font: FONT_SEMIBOLD, size: 9, color: INK, width: CONTENT_W }) + 3;
      view.taxSummary!.columns.forEach((label, i) => {
        drawText(doc, label, MARGIN_X + i * colW, cy, { font: FONT_REGULAR, size: 9, color: MUTED, width: colW, align: i ? "right" : "left" });
      });
      cy += LINE_H(9) + 2;
      hRule(doc, MARGIN_X, PAGE_W - MARGIN_X, cy, RULE, 0.6);
      return cy;
    };
    y += 14;
    if (y + LINE_H(9) * 3 > BOTTOM_LIMIT) y = startPage(doc);
    y = drawTaxHeader(y);
    for (const cells of view.taxSummary.rows) {
      if (y + LINE_H(9) + 4 > BOTTOM_LIMIT) {
        y = startPage(doc);
        y = drawTaxHeader(y);
      }
      cells.forEach((val, i) => {
        drawText(doc, val, MARGIN_X + i * colW, y + 2, { font: FONT_REGULAR, size: 9, color: INK, width: colW, align: i ? "right" : "left" });
      });
      y += LINE_H(9) + 4;
    }
  }

  // Payment details
  if (view.payment.length > 0) {
    const payH = LINE_H(9) * (view.payment.length + 1);
    y += 14;
    if (y + payH > BOTTOM_LIMIT) y = startPage(doc);
    y += drawText(doc, "Pay to", MARGIN_X, y, { font: FONT_SEMIBOLD, size: 9, color: INK, width: CONTENT_W });
    for (const row of view.payment) {
      drawText(doc, row.label, MARGIN_X, y, { font: FONT_REGULAR, size: 9, color: MUTED, width: 74 });
      y += drawText(doc, row.value, MARGIN_X + 74, y, { font: FONT_REGULAR, size: 9, color: INK, width: CONTENT_W - 74 });
    }
  }

  // Sections (terms, notes)
  for (const section of view.sections) {
    y += 10;
    if (y + LINE_H(9) + 14 > BOTTOM_LIMIT) y = startPage(doc);
    y += drawText(doc, section.heading, MARGIN_X, y, { font: FONT_SEMIBOLD, size: 9, color: INK, width: CONTENT_W });
    y += drawText(doc, section.body, MARGIN_X, y, { font: FONT_REGULAR, size: 9, color: INK, width: CONTENT_W });
  }

  // Statutory statements
  if (view.statements.length > 0) {
    y += 10;
    for (const line of view.statements) {
      const lh = measureHeight(doc, line, CONTENT_W, FONT_REGULAR, 8);
      if (y + lh > BOTTOM_LIMIT) y = startPage(doc);
      y += drawText(doc, line, MARGIN_X, y, { font: FONT_REGULAR, size: 8, color: MUTED, width: CONTENT_W });
    }
  }

  drawSignature(doc, view.signatory, options.signature, y);

  const count = doc.bufferedPageRange().count - start;
  return { start, count, running: `${view.title} ${view.meta[0]?.value ?? ""}, ${view.seller.name}`, watermark: options.watermark };
}

export async function renderLineDocumentPdfKit(view: DocumentView, options: PdfOptions): Promise<Buffer> {
  const fonts = await loadFonts();
  const { doc, finish } = createPdf(fonts, `${view.title} ${view.meta[0]?.value ?? ""}`, view.seller.name);
  const ranges: CopyPageRange[] = [];
  for (const label of options.copies ?? [null]) {
    ranges.push(renderCopy(doc, view, options, label));
  }
  for (const range of ranges) decorateCopyPages(doc, range);
  return finish();
}

export async function renderReceiptPdfKit(
  view: ReceiptView,
  options: Pick<PdfOptions, "watermark" | "brandColor" | "logo" | "signature">,
): Promise<Buffer> {
  const fonts = await loadFonts();
  const color = options.brandColor || DEFAULT_BRAND_COLOR;
  const { doc, finish } = createPdf(fonts, `Receipt ${view.number}`, view.seller.name);

  let y = startPage(doc);
  const start = 0;

  // Header
  const sellerW = CONTENT_W * 0.55;
  const rightW = CONTENT_W * 0.42;
  let sy = y;
  if (options.logo) sy += drawLogo(doc, options.logo, MARGIN_X, sy, "left");
  sy += drawText(doc, view.seller.name, MARGIN_X, sy, { font: FONT_EXTRABOLD, size: 13, color, width: sellerW });
  for (const line of view.seller.lines) {
    sy += drawText(doc, line, MARGIN_X, sy, { font: FONT_REGULAR, size: 9, color: INK, width: sellerW });
  }
  let ry = y;
  ry += drawText(doc, "Payment Receipt", PAGE_W - MARGIN_X - rightW, ry, { font: FONT_EXTRABOLD, size: 20, color, width: rightW, align: "right" });
  ry += 6;
  ry += drawText(doc, `Receipt no. ${view.number}`, PAGE_W - MARGIN_X - rightW, ry, { font: FONT_REGULAR, size: 9, color: INK, width: rightW, align: "right" });
  ry += drawText(doc, view.date, PAGE_W - MARGIN_X - rightW, ry, { font: FONT_REGULAR, size: 9, color: INK, width: rightW, align: "right" });
  y = Math.max(sy, ry) + 14;
  hRule(doc, MARGIN_X, PAGE_W - MARGIN_X, y, color, 1.5);

  // Amount box
  y += 22;
  const boxH = 18 * 2 + LINE_H(9) + LINE_H(26) + measureHeight(doc, view.words, CONTENT_W - 36, FONT_REGULAR, 9);
  boxBorder(doc, MARGIN_X, y, CONTENT_W, boxH, RULE, 0.8);
  let by = y + 18;
  by += drawText(doc, "Amount received", MARGIN_X + 18, by, { font: FONT_REGULAR, size: 9, color: MUTED, width: CONTENT_W - 36 });
  by += drawText(doc, view.amount, MARGIN_X + 18, by, { font: FONT_EXTRABOLD, size: 26, color: INK, width: CONTENT_W - 36 });
  drawText(doc, view.words, MARGIN_X + 18, by, { font: FONT_REGULAR, size: 9, color: INK, width: CONTENT_W - 36 });
  y += boxH;

  // Customer
  y += 18;
  y += drawText(doc, "Received from", MARGIN_X, y, { font: FONT_REGULAR, size: 9, color: MUTED, width: CONTENT_W });
  y += drawText(doc, view.customer.name, MARGIN_X, y, { font: FONT_SEMIBOLD, size: 11, color: INK, width: CONTENT_W });
  for (const line of view.customer.lines) {
    y += drawText(doc, line, MARGIN_X, y, { font: FONT_REGULAR, size: 9, color: INK, width: CONTENT_W });
  }

  // Rows
  y += 14;
  for (const row of view.rows) {
    const rh = Math.max(LINE_H(9), measureHeight(doc, row.value, CONTENT_W - 130, FONT_SEMIBOLD, 9)) + 10;
    if (y + rh > BOTTOM_LIMIT) y = startPage(doc);
    drawText(doc, row.label, MARGIN_X, y + 5, { font: FONT_REGULAR, size: 9, color: MUTED, width: 130 });
    drawText(doc, row.value, MARGIN_X + 130, y + 5, { font: FONT_SEMIBOLD, size: 9, color: INK, width: CONTENT_W - 130 });
    hRule(doc, MARGIN_X, PAGE_W - MARGIN_X, y + rh, RULE, 0.6);
    y += rh;
  }

  if (view.notes) {
    y += 14;
    y += drawText(doc, view.notes, MARGIN_X, y, { font: FONT_REGULAR, size: 9, color: INK, width: CONTENT_W });
  }

  drawSignature(doc, view.signatory, options.signature, y);
  decorateCopyPages(doc, { start, count: doc.bufferedPageRange().count, running: `Receipt ${view.number}, ${view.seller.name}`, watermark: options.watermark });
  return finish();
}
