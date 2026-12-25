import { route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { pdfResponse } from "@/modules/pdf/response";
import { invoicePdf } from "@/modules/pdf/service";

/** Reads two presentation options only. Watermark and branding come from the subscription. */
export const GET = route("user", async ({ request, params, user }) => {
  await rateLimit(`pdf:${user.id}`, 60, 60);
  const query = request.nextUrl.searchParams;
  return pdfResponse(await invoicePdf(user.id, params.id!, query.get("copies") === "3"), query.get("inline") === "1");
});
