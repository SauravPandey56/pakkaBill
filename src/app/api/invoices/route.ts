import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import { ok, readJson, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { invoiceSchema } from "@/modules/documents/schema";
import { createInvoice, listInvoices } from "@/modules/invoice/service";

const date = z.string().refine(isIsoDate).optional().catch(undefined);
const filters = z.object({
  search: z.string().max(100).optional().catch(undefined),
  status: z.enum(["DRAFT", "ISSUED", "PAID", "CANCELLED"]).optional().catch(undefined),
  from: date,
  to: date,
  page: z.coerce.number().int().min(1).max(100_000).optional().catch(undefined),
});

export const GET = route("user", async ({ request, user }) =>
  ok(await listInvoices(user.id, filters.parse(Object.fromEntries(request.nextUrl.searchParams)))));

export const POST = route("user", async ({ request, user }) => {
  const key = request.headers.get("idempotency-key") ?? "";
  if (!/^[\w-]{16,64}$/.test(key)) throw new AppError(400, "IDEMPOTENCY_KEY", "Send an Idempotency-Key header of 16 to 64 characters.");
  await rateLimit(`invoice-create:${user.id}`, 60, 60);
  const { id, created } = await createInvoice(user.id, await readJson(request, invoiceSchema), key);
  return ok({ id }, created ? 201 : 200);
});
