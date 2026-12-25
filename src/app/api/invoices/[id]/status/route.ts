import { z } from "zod";
import { ok, readJson, route } from "@/lib/http";
import { setInvoiceStatus } from "@/modules/invoice/service";

const schema = z.object({ status: z.enum(["DRAFT", "ISSUED", "PAID", "CANCELLED"]) });

export const PATCH = route("user", async ({ request, params, user }) => {
  const { status } = await readJson(request, schema);
  await setInvoiceStatus(user.id, params.id!, status);
  return ok();
});
