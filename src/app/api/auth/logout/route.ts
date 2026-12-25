import { ok, route } from "@/lib/http";
import { clearSessionCookie, readSessionToken, revokeSession } from "@/modules/auth/session";

export const POST = route("public", async ({ request }) => {
  const token = readSessionToken(request.cookies);
  if (token) await revokeSession(token);
  const response = ok();
  clearSessionCookie(response);
  return response;
});
