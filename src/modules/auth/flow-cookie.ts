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
const deviceSeal = (id: string, login: string) => hmacSha256(env().AUTH_SECRET, `device:${id}:${sha256(login)}`);

/**
 * The id of a browser that has logged in to this account before, or undefined. Such a browser has
 * its own limits, so strangers who use up the limits for an address cannot lock its owner out.
 * `login` is the email or admin username. A username has no @, so one never passes for the other.
 */
export function knownDevice(request: NextRequest, login: string): string | undefined {
  const [id, seal] = (request.cookies.get(cookieName(DEVICE))?.value ?? "").split(".");
  return id && seal && safeEqual(seal, deviceSeal(id, login)) ? id : undefined;
}

export interface SignIn { userId: string; email: string; passwordHash?: string; adminUsername?: string }

/** Always issues a new session token at sign-in, which rules out session fixation. */
export async function signInResponse(request: NextRequest, { userId, email, passwordHash, adminUsername }: SignIn): Promise<NextResponse> {
  const token = await createSession(userId, request.headers.get("user-agent"), { passwordHash, adminUsername });
  const response = ok();
  setSessionCookie(response, token);
  clearFlow(response);
  const login = adminUsername ?? email;
  const device = knownDevice(request, login) ?? randomToken(16);
  response.cookies.set(cookieName(DEVICE), `${device}.${deviceSeal(device, login)}`, cookieOptions(180 * 86_400));
  return response;
}
