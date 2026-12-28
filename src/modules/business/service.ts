import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { AssetKind } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { isCloudflareWorkers } from "@/lib/runtime";
import { getEntitlements } from "@/modules/subscription/entitlements";
import type { BusinessInput } from "./schema";

const NULLABLE = [
  "gstin", "email", "phone", "bankName", "accountName", "accountNumber", "ifsc", "upiId", "signatoryName", "defaultTerms", "defaultNotes", "brandColor",
] as const satisfies (keyof BusinessInput)[];

export async function getBusiness(userId: string): Promise<BusinessInput | null> {
  const db = await getDb();
  const row = await db.businessProfile.findUnique({ where: { userId } });
  if (!row) return null;
  const text = Object.fromEntries(NULLABLE.map((key) => [key, row[key] ?? ""])) as Record<(typeof NULLABLE)[number], string>;
  return { name: row.name, address: row.address, stateCode: row.stateCode, invoicePrefix: row.invoicePrefix, ...text };
}

export async function saveBusiness(userId: string, input: BusinessInput): Promise<void> {
  const db = await getDb();
  const current = await db.businessProfile.findUnique({ where: { userId }, select: { brandColor: true } });
  // A lapsed plan may resubmit the colour it already has; only a new one needs Premium.
  if (input.brandColor && input.brandColor !== current?.brandColor && !(await getEntitlements(db, userId)).branding) {
    throw new AppError(403, "PREMIUM_REQUIRED", "A custom brand colour is part of Premium.", { brandColor: "Part of Premium" });
  }
  const data = { ...input, ...Object.fromEntries(NULLABLE.map((key) => [key, input[key] || null])) };
  await db.businessProfile.upsert({ where: { userId }, create: { ...data, userId }, update: data });
}

export const MAX_ASSET_BYTES = 1024 * 1024;
const MAX_INPUT_PIXELS = 24_000_000;
const PNG_SIGNATURE = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** PNG and JPEG only, recognised by content. SVG and everything else is refused before any decoder runs. */
function isPngOrJpeg(bytes: Uint8Array): boolean {
  const png = bytes.length >= 8 && PNG_SIGNATURE.every((byte, i) => bytes[i] === byte);
  const jpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return png || jpeg;
}

/** Reads pixel dimensions from a PNG's IHDR chunk without a native decoder. */
export function readPngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24 || !PNG_SIGNATURE.every((byte, i) => bytes[i] === byte)) return null;
  // IHDR must be the first chunk (bytes 12..15 = "IHDR").
  if (bytes[12] !== 0x49 || bytes[13] !== 0x48 || bytes[14] !== 0x44 || bytes[15] !== 0x52) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  if (width === 0 || height === 0) return null;
  return { width, height };
}

function bytesToStream(bytes: Uint8Array): ReadableStream<Uint8Array> {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}

async function sanitizeWithCloudflareImages(bytes: Uint8Array): Promise<{ bytes: Uint8Array<ArrayBuffer>; width: number; height: number }> {
  const { env } = await getCloudflareContext({ async: true });
  const images = env.IMAGES;
  if (!images) throw new Error("IMAGES binding is not configured");
  const info = await images.info(bytesToStream(bytes));
  if (info.format !== "image/png" && info.format !== "image/jpeg") {
    throw new Error("Unsupported image format");
  }
  if (info.width <= 0 || info.height <= 0 || info.width * info.height > MAX_INPUT_PIXELS) {
    throw new Error("Image dimensions out of range");
  }
  const result = await images
    .input(bytesToStream(bytes))
    .transform({ width: 800, height: 400, fit: "scale-down" })
    .output({ format: "image/png" });
  const output = new Uint8Array(await result.response().arrayBuffer());
  const dims = readPngDimensions(output);
  if (!dims) throw new Error("Invalid PNG output from Cloudflare Images");
  return { bytes: output, width: dims.width, height: dims.height };
}

/** Re-encodes to a small PNG. Metadata, trailing data and anything hidden in the original are dropped. */
export async function sanitizeImage(bytes: Buffer): Promise<{ bytes: Uint8Array<ArrayBuffer>; width: number; height: number }> {
  const invalid = new AppError(422, "BAD_IMAGE", "Upload a PNG or JPEG image under 1 MB.");
  if (bytes.length === 0 || bytes.length > MAX_ASSET_BYTES || !isPngOrJpeg(bytes)) throw invalid;
  try {
    if (isCloudflareWorkers()) {
      return await sanitizeWithCloudflareImages(bytes);
    }
    const sharp = (await import("sharp")).default;
    const { data, info } = await sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error", pages: 1 })
      .rotate()
      .resize({ width: 800, height: 400, fit: "inside", withoutEnlargement: true })
      .png({ compressionLevel: 9 })
      .toBuffer({ resolveWithObject: true });
    return { bytes: new Uint8Array(data), width: info.width, height: info.height };
  } catch {
    throw invalid;
  }
}

export async function saveAsset(userId: string, kind: AssetKind, upload: Buffer): Promise<void> {
  const db = await getDb();
  if (kind === "LOGO" && !(await getEntitlements(db, userId)).branding) {
    throw new AppError(403, "PREMIUM_REQUIRED", "Your own logo on invoices is part of Premium.");
  }
  const image = { ...(await sanitizeImage(upload)), mime: "image/png" };
  await db.businessAsset.upsert({ where: { userId_kind: { userId, kind } }, create: { ...image, userId, kind }, update: image });
}

export async function getAsset(userId: string, kind: AssetKind) {
  const db = await getDb();
  return db.businessAsset.findUnique({ where: { userId_kind: { userId, kind } } });
}
export async function deleteAsset(userId: string, kind: AssetKind) {
  const db = await getDb();
  return db.businessAsset.deleteMany({ where: { userId, kind } });
}

export async function listAssets(userId: string): Promise<Partial<Record<AssetKind, number>>> {
  const db = await getDb();
  const rows = await db.businessAsset.findMany({ where: { userId }, select: { kind: true, updatedAt: true } });
  return Object.fromEntries(rows.map((row) => [row.kind, row.updatedAt.getTime()]));
}
