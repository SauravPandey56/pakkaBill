import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, cookieNameFor } from "@/config/session";
import { contentSecurityPolicy } from "@/lib/csp";

const PRIVATE = /^\/(dashboard|admin|login|register|forgot-password)(\/|$)/;

/** The address as Next.js reads it when it picks the page. One that cannot be decoded gets the strict policy. */
function decoded(pathname: string): string | null {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return null;
  }
}

/**
 * Sets the Content-Security-Policy, and sends visitors with no session cookie to
 * log in. That is only a shortcut: every page and API route checks the session itself.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const path = decoded(pathname);
  if (path !== null && /^\/dashboard(\/|$)/.test(path) && !request.cookies.has(cookieNameFor(SESSION_COOKIE, process.env.APP_URL))) {
    const login = new URL("/login", process.env.APP_URL ?? request.url);
    login.searchParams.set("next", pathname + search);
    return NextResponse.redirect(login);
  }
  const nonce = path === null || PRIVATE.test(path) ? btoa(crypto.randomUUID()) : undefined;
  const policy = contentSecurityPolicy({
    nonce,
    https: process.env.APP_URL?.startsWith("https://") ?? false,
    dev: process.env.NODE_ENV === "development",
  });
  const headers = new Headers(request.headers);
  // Next.js reads the nonce from this request header and puts it on its own scripts.
  if (nonce) headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  // Everything except the API, build files and the public files in src/app. Named one by one: any page address may end in ".png".
  matcher: ["/((?!api/|_next/static|_next/image|(?:icon\\.svg|apple-icon\\.png|favicon\\.ico|robots\\.txt|sitemap\\.xml|opengraph-image)$).*)"],
};
