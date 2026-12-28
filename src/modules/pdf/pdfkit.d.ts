declare module "pdfkit" {
  interface PDFDocumentOptions {
    size?: string | [number, number];
    margin?: number;
    margins?: { top: number; bottom: number; left: number; right: number };
    autoFirstPage?: boolean;
    bufferPages?: boolean;
    font?: string | Uint8Array | Buffer | null;
    info?: Record<string, string | undefined>;
  }

  interface TextOptions {
    width?: number;
    height?: number;
    align?: "left" | "center" | "right" | "justify";
    lineBreak?: boolean;
    lineGap?: number;
    ellipsis?: boolean | string;
    continued?: boolean;
  }

  interface ImageOptions {
    width?: number;
    height?: number;
    fit?: [number, number];
    align?: "left" | "center" | "right";
    valign?: "top" | "center" | "bottom";
  }

  export interface PDFKitDocument {
    x: number;
    y: number;
    page: { width: number; height: number };
    addPage(options?: PDFDocumentOptions): this;
    switchToPage(index: number): this;
    bufferedPageRange(): { start: number; count: number };
    registerFont(name: string, src: Uint8Array | Buffer | string): this;
    font(name: string): this;
    fontSize(size: number): this;
    fillColor(color: string, opacity?: number): this;
    strokeColor(color: string, opacity?: number): this;
    opacity(opacity: number): this;
    fillOpacity(opacity: number): this;
    lineWidth(width: number): this;
    rect(x: number, y: number, w: number, h: number): this;
    moveTo(x: number, y: number): this;
    lineTo(x: number, y: number): this;
    fill(color?: string): this;
    stroke(color?: string): this;
    fillAndStroke(fillColor?: string, strokeColor?: string): this;
    save(): this;
    restore(): this;
    rotate(angle: number, options?: { origin?: [number, number] }): this;
    text(text: string, x?: number, y?: number, options?: TextOptions): this;
    heightOfString(text: string, options?: TextOptions): number;
    widthOfString(text: string, options?: TextOptions): number;
    image(src: Uint8Array | Buffer, x?: number, y?: number, options?: ImageOptions): this;
    on(event: "data", listener: (chunk: Uint8Array) => void): this;
    on(event: "end", listener: () => void): this;
    on(event: "error", listener: (err: Error) => void): this;
    end(): void;
  }

  interface PDFKitConstructor {
    new (options?: PDFDocumentOptions): PDFKitDocument;
  }

  const PDFDocument: PDFKitConstructor;
  export default PDFDocument;
}
