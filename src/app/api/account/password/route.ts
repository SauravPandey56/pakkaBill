import { ok, readJson, route } from "@/lib/http";
import { changePasswordSchema } from "@/modules/auth/schema";
import { changePassword } from "@/modules/auth/service";
import { setSessionCookie } from "@/modules/auth/session";

export const POST = route("user", async ({ request, user }) => {
  const { currentPassword, newPassword } = await readJson(request, changePasswordSchema);
  const token = await changePassword(user, currentPassword, newPassword);
  const response = ok();
  setSessionCookie(response, token);
  return response;
});
