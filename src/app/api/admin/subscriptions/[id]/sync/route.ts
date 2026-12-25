import { ok, route } from "@/lib/http";
import { adminSyncSubscription } from "@/modules/admin/service";

export const POST = route("admin", async ({ params, user }) => {
  await adminSyncSubscription(user.id, params.id!);
  return ok();
});
