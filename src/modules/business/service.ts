import "server-only";
import sharp from "sharp";
import type { AssetKind } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { getEntitlements } from "@/modules/subscription/entitlements";
import type { BusinessInput } from "./schema";

const NULLABLE = [
  "gstin", "email", "phone", "bankName", "accountName", "accountNumber", "ifsc", "upiId", "signatoryName", "defaultTerms", "defaultNotes", "brandColor",
] as const satisfies (keyof BusinessInput)[];

export async function getBusiness(userId: string): Promise<BusinessInput | null> {
  const row = await db.businessProfile.findUnique({ where: { userId } });
  if (!row) return null;
  const text = Object.fromEntries(NULLABLE.map((key) => [key, row[key] ?? ""])) as Record<(typeof NULLABLE)[number], string>;
  return { name: row.name, address: row.address, stateCode: row.stateCode, invoicePrefix: row.invoicePrefix, ...text };
}

export async function saveBusiness(userId: string, input: BusinessInput): Promise<void> {
  const current = await db.businessProfile.findUnique({ where: { userId }, select: { brandColor: true } });
  // A lapsed plan may resubmit the colour it already has; only a new one needs Premium.
  if (input.brandColor && input.brandColor !== current?.brandColor && !(await getEntitlements(db, userId)).branding) {
    throw new AppError(403, "PREMIUM_REQUIRED", "A custom brand colour is part of Premium.", { brandColor: "Part of Premium" });
  }
  const data = { ...input, ...Object.fromEntries(NULLABLE.map((key) => [key, input[key] || null])) };
  await db.businessProfile.upsert({ where: { userId }, create: { ...data, userId }, update: data });
}

export const MAX_ASSET_BYTES = 1024 * 1024;

/** PNG and JPEG only, recognised by content. SVG and everything else is refused before any decoder runs. */
function isPngOrJpeg(bytes: Buffer): boolean {
  const png = bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return png || jpeg;
}

/** Re-encodes to a small PNG. Metadata, trailing data and anything hidden in the original are dropped. */
export async function sanitizeImage(bytes: Buffer): Promise<{ bytes: Uint8Array<ArrayBuffer>; width: number; height: number }> {
  const invalid = new AppError(422, "BAD_IMAGE", "Upload a PNG or JPEG image under 1 MB.");
  if (bytes.length === 0 || bytes.length > MAX_ASSET_BYTES || !isPngOrJpeg(bytes)) throw invalid;
  try {
    const { data, info } = await sharp(bytes, { limitInputPixels: 24_000_000, failOn: "error", pages: 1 })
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
  if (kind === "LOGO" && !(await getEntitlements(db, userId)).branding) {
    throw new AppError(403, "PREMIUM_REQUIRED", "Your own logo on invoices is part of Premium.");
  }
  const image = { ...(await sanitizeImage(upload)), mime: "image/png" };
  await db.businessAsset.upsert({ where: { userId_kind: { userId, kind } }, create: { ...image, userId, kind }, update: image });
}

export const getAsset = (userId: string, kind: AssetKind) => db.businessAsset.findUnique({ where: { userId_kind: { userId, kind } } });
export const deleteAsset = (userId: string, kind: AssetKind) => db.businessAsset.deleteMany({ where: { userId, kind } });

export async function listAssets(userId: string): Promise<Partial<Record<AssetKind, number>>> {
  const rows = await db.businessAsset.findMany({ where: { userId }, select: { kind: true, updatedAt: true } });
  return Object.fromEntries(rows.map((row) => [row.kind, row.updatedAt.getTime()]));
}
