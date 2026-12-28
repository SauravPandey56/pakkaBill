import { getDb } from "@/lib/db";
import { ok, route } from "@/lib/http";
import { renewSession, setSessionCookie } from "@/modules/auth/session";

/** Signs out every other device. */
export const DELETE = route("user", async ({ user }) => {
  const db = await getDb();
  const { token, count } = await db.$transaction((tx) => renewSession(tx, user));
  const response = ok({ ok: true, count });
  setSessionCookie(response, token);
  return response;
});
