import { readFile } from "node:fs/promises";
import path from "node:path";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { ImageResponse } from "next/og";
import { brand } from "@/config/brand";
import { FREE_INVOICE_LIMIT } from "@/config/plans";
import { isCloudflareWorkers } from "@/lib/runtime";

export const alt = `${brand.name}: ${brand.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// The share card is a PNG, so it cannot read the CSS tokens. These are their values.
const INK = "#1c2136";
const CANARY = "#f3d73a";

async function loadHeadingFont(): Promise<ArrayBuffer> {
  if (isCloudflareWorkers()) {
    const { env } = await getCloudflareContext({ async: true });
    if (!env.ASSETS) throw new Error("ASSETS binding is not configured for OpenGraph font");
    const response = await env.ASSETS.fetch(new URL("/fonts/AnekDevanagari_800ExtraBold.ttf", "https://assets.local"));
    if (!response.ok) throw new Error(`Failed to load AnekDevanagari_800ExtraBold.ttf (HTTP ${response.status})`);
    return response.arrayBuffer();
  }
  const bytes = await readFile(path.join(process.cwd(), "src/assets/fonts/AnekDevanagari_800ExtraBold.ttf"));
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
}

/** The share card, drawn once at build time. */
export default async function OpenGraphImage() {
  const font = await loadHeadingFont();
  const leaf = (background: string, left: number, top: number, rotate: number) => (
    <div style={{ position: "absolute", left, top, width: 330, height: 460, background, border: `4px solid ${INK}`, borderRadius: 8, transform: `rotate(${rotate}deg)`, display: "flex", flexDirection: "column", padding: 34, gap: 20 }}>
      <div style={{ width: 150, height: 18, background: INK }} />
      <div style={{ width: 254, height: 5, background: INK, marginTop: 24 }} />
      {[220, 254, 190, 236].map((width) => <div key={width} style={{ width, height: 9, background: INK, opacity: 0.35 }} />)}
      <div style={{ width: 130, height: 26, background: INK, marginTop: "auto", marginLeft: "auto" }} />
    </div>
  );
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", background: CANARY, color: INK, fontFamily: "Anek", padding: 72 }}>
      <div style={{ display: "flex", flexDirection: "column", width: 640 }}>
        <div style={{ fontSize: 40 }}>{brand.name}</div>
        <div style={{ fontSize: 94, lineHeight: 1.02, marginTop: 48 }}>Make every bill a pakka bill.</div>
        <div style={{ fontSize: 34, marginTop: "auto" }}>{`GST invoices for India. ${FREE_INVOICE_LIMIT} a month free.`}</div>
      </div>
      {leaf("#fdf1b8", 850, 70, 12)}
      {leaf("#f7bccb", 805, 78, 6)}
      {leaf("#ffffff", 755, 90, 0)}
    </div>,
    { ...size, fonts: [{ name: "Anek", data: font, weight: 800 }] },
  );
}
