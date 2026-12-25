/** Layout switches for each template. The HTML preview and the PDF read the same table. */
export interface TemplateStyle {
  header: "split" | "centered" | "band";
  table: "ruled" | "grid";
  dense: boolean;
}

export const TEMPLATE_STYLES: Record<string, TemplateStyle> = {
  classic: { header: "split", table: "ruled", dense: false },
  compact: { header: "split", table: "ruled", dense: true },
  letterhead: { header: "centered", table: "ruled", dense: false },
  band: { header: "band", table: "ruled", dense: false },
  ledger: { header: "split", table: "grid", dense: false },
};

export const PREMIUM_TEMPLATE_KEYS: readonly string[] = ["letterhead", "band", "ledger"];
export const DEFAULT_TEMPLATE = "classic";
export const templateStyle = (key: string): TemplateStyle => TEMPLATE_STYLES[key] ?? TEMPLATE_STYLES[DEFAULT_TEMPLATE]!;
/** Ink used when no brand colour applies. */
export const DEFAULT_BRAND_COLOR = "#1f2540";

/** Black or white, whichever reads better on the given #rrggbb colour. */
export function readableOn(hex: string): "#ffffff" | "#14172a" {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? "#14172a" : "#ffffff";
}
