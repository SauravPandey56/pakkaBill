import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { clientIp, route } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { beginGoogle } from "@/modules/auth/google";
import { cookieName, cookieOptions, requireRecentLogin, safeNextPath } from "@/modules/auth/session";

export const GET = route("public", async ({ request, user }) => {
  await rateLimit(`google-ip:${clientIp(request)}`, 40, 3600);
  const query = request.nextUrl.searchParams;
  const link = query.get("link") === "1" && user !== null;
  if (link) {
    try {
      requireRecentLogin(user);
    } catch (error) {
      // A page visit, not an API call: Settings explains what to do.
      return NextResponse.redirect(new URL(`/dashboard/settings?error=${(error as AppError).code}`, env().APP_URL));
    }
  }
  const { url, attempt } = beginGoogle(link ? "/dashboard/settings" : safeNextPath(query.get("next")), link);
  const response = NextResponse.redirect(url);
  response.cookies.set(cookieName("pb_oauth"), JSON.stringify(attempt), cookieOptions(600));
  return response;
});
