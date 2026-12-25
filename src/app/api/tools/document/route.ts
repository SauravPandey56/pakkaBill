import { clientIp, readJson, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { toolDocumentSchema } from "@/modules/documents/schema";
import { pdfResponse } from "@/modules/pdf/response";
import { limitPdfWork, toolPdf } from "@/modules/pdf/service";

/** Public PDF endpoint for the document tools. Nothing is stored. Tax invoices cannot be made here. */
export const POST = route("public", async ({ request, user }) => {
  const who = user ? user.id : `ip:${clientIp(request)}`;
  await rateLimit(`tool-pdf:${who}`, 30, 600);
  const document = await readJson(request, toolDocumentSchema);
  await limitPdfWork(who, document.kind === "RECEIPT" ? 1 : document.data.items.length, { copies: document.kind === "CHALLAN" ? 3 : 1, visitor: !user });
  return pdfResponse(await toolPdf(user?.id ?? null, document), false);
});
