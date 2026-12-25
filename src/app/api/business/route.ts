import { ok, readJson, route } from "@/lib/http";
import { businessSchema } from "@/modules/business/schema";
import { saveBusiness } from "@/modules/business/service";

export const PUT = route("user", async ({ request, user }) => {
  await saveBusiness(user.id, await readJson(request, businessSchema));
  return ok();
});
