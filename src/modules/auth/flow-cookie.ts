import "server-only";
import type { NextRequest, NextResponse } from "next/server";
import { hmacSha256, randomToken, safeEqual, sha256 } from "@/lib/crypto";
import { env } from "@/lib/env";
import { ok } from "@/lib/http";
import { cookieName, cookieOptions, createSession, setSessionCookie } from "./session";

const FLOW = "pb_flow";

export const readFlow = (request: NextRequest) => request.cookies.get(cookieName(FLOW))?.value;
export const setFlow = (response: NextResponse, token: string) => response.cookies.set(cookieName(FLOW), token, cookieOptions(3600));
export const clearFlow = (response: NextResponse) => response.cookies.set(cookieName(FLOW), "", cookieOptions(0));

const DEVICE = "pb_device";
const deviceSeal = (id: string, email: string) => hmacSha256(env().AUTH_SECRET, `device:${id}:${sha256(email)}`);

/**
 * The id of a browser that has logged in to this account before, or undefined. Such a browser has
 * its own limits, so strangers who use up the limits for an address cannot lock its owner out.
 */
export function knownDevice(request: NextRequest, email: string): string | undefined {
  const [id, seal] = (request.cookies.get(cookieName(DEVICE))?.value ?? "").split(".");
  return id && seal && safeEqual(seal, deviceSeal(id, email)) ? id : undefined;
}

export interface SignIn { userId: string; email: string; passwordHash?: string }

/** Always issues a new session token at sign-in, which rules out session fixation. */
export async function signInResponse(request: NextRequest, { userId, email, passwordHash }: SignIn): Promise<NextResponse> {
  const token = await createSession(userId, request.headers.get("user-agent"), passwordHash);
  const response = ok();
  setSessionCookie(response, token);
  clearFlow(response);
  const device = knownDevice(request, email) ?? randomToken(16);
  response.cookies.set(cookieName(DEVICE), `${device}.${deviceSeal(device, email)}`, cookieOptions(180 * 86_400));
  return response;
}
