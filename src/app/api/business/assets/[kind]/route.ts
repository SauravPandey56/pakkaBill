import type { AssetKind } from "@/generated/prisma/client";
import { notFound } from "@/lib/errors";
import { ok, readBody, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { deleteAsset, getAsset, MAX_ASSET_BYTES, saveAsset } from "@/modules/business/service";

function kindOf(value: string | undefined): AssetKind {
  if (value === "logo") return "LOGO";
  if (value === "signature") return "SIGNATURE";
  throw notFound("That file");
}

export const GET = route("user", async ({ params, user }) => {
  const asset = await getAsset(user.id, kindOf(params.kind));
  if (!asset) throw notFound("That file");
  return new Response(asset.bytes, {
    headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" },
  });
});

/** The body is the raw file. Its declared type is ignored; the content decides. */
export const PUT = route("user", async ({ request, params, user }) => {
  const kind = kindOf(params.kind);
  await rateLimit(`upload:${user.id}`, 30, 3600);
  await saveAsset(user.id, kind, await readBody(request, MAX_ASSET_BYTES));
  return ok();
});

export const DELETE = route("user", async ({ params, user }) => {
  await deleteAsset(user.id, kindOf(params.kind));
  return ok();
});
