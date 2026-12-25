import { ok, readJson, route } from "@/lib/http";
import { invoiceSchema } from "@/modules/documents/schema";
import { deleteInvoice, getInvoice, updateInvoice } from "@/modules/invoice/service";

export const GET = route("user", async ({ params, user }) => {
  const { id, input } = await getInvoice(user.id, params.id!);
  return ok({ id, invoice: input });
});

export const PUT = route("user", async ({ request, params, user }) => {
  await updateInvoice(user.id, params.id!, await readJson(request, invoiceSchema));
  return ok({ id: params.id });
});

export const DELETE = route("user", async ({ params, user }) => {
  await deleteInvoice(user.id, params.id!);
  return ok();
});
