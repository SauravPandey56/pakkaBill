import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { env } from "@/lib/env";
import { clientIp, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { finishGoogle, resolveGoogleUser } from "@/modules/auth/google";
import { cookieName, cookieOptions, createSession, requireRecentLogin, safeNextPath, setSessionCookie } from "@/modules/auth/session";

const attemptSchema = z.object({ state: z.string(), nonce: z.string(), verifier: z.string(), next: z.string(), link: z.boolean() });

/** Messages shown on the login page, keyed so nothing from the URL is ever echoed. */
const KNOWN = new Set(["BAD_STATE", "GOOGLE_UNVERIFIED", "LINK_REQUIRED", "GOOGLE_IN_USE", "GOOGLE_NOT_ALLOWED", "SUSPENDED", "LOGIN_AGAIN"]);

export const GET = route("public", async ({ request, user }) => {
  const query = request.nextUrl.searchParams;
  const cookie = request.cookies.get(cookieName("pb_oauth"))?.value;
  let response: NextResponse;
  let linking = false;
  try {
    const parsed = attemptSchema.safeParse(cookie ? JSON.parse(cookie) : null);
    const code = query.get("code");
    if (!parsed.success || !code) throw new AppError(400, "BAD_STATE", "That sign-in attempt has expired.");
    linking = parsed.data.link;
    if (linking && !user) throw new AppError(401, "BAD_STATE", "Log in before connecting Google.");
    // Checked again here, because the cookie that says "linking" is not proof. Allows for the time spent at Google.
    if (linking) requireRecentLogin(user!, 25);
    await rateLimit(`google-callback-ip:${clientIp(request)}`, 40, 3600);
    const profile = await finishGoogle(code, query.get("state") ?? "", parsed.data);
    const { userId } = await resolveGoogleUser(profile, linking ? user!.id : undefined);
    response = NextResponse.redirect(new URL(safeNextPath(parsed.data.next), env().APP_URL));
    if (!linking) setSessionCookie(response, await createSession(userId, request.headers.get("user-agent")));
  } catch (error) {
    const code = error instanceof AppError && KNOWN.has(error.code) ? error.code : "GOOGLE_FAILED";
    if (code === "GOOGLE_FAILED") console.error("Google sign-in failed", error instanceof Error ? error.message : "unknown error");
    response = NextResponse.redirect(new URL(`${linking ? "/dashboard/settings" : "/login"}?error=${code}`, env().APP_URL));
  }
  response.cookies.set(cookieName("pb_oauth"), "", cookieOptions(0));
  return response;
});
