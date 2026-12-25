import { ok, readJson, route } from "@/lib/http";
import { adminUserAction, applyUserAction } from "@/modules/admin/service";

export const PATCH = route("admin", async ({ request, params, user }) => {
  await applyUserAction(user.id, params.id!, await readJson(request, adminUserAction));
  return ok();
});
