import { ok, route } from "@/lib/http";
import { disconnectGoogle } from "@/modules/auth/service";

export const DELETE = route("user", async ({ user }) => {
  await disconnectGoogle(user);
  return ok();
});
