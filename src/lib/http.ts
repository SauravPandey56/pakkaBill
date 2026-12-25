import "server-only";
import { isIPv6 } from "node:net";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { readSessionToken, resolveSession, type SessionUser } from "@/modules/auth/session";
import { fieldErrors } from "@/modules/documents/schema";
import { hmacSha256 } from "./crypto";
import { env } from "./env";
import { AppError, notFound } from "./errors";
import { isId } from "./paging";
import { rateLimit } from "./rate-limit";

type Access = "public" | "user" | "admin";
type Params = Record<string, string>;
interface Context<A extends Access> {
  request: NextRequest;
  params: Params;
  user: A extends "public" ? SessionUser | null : SessionUser;
}
type Handler<A extends Access> = (context: Context<A>) => Promise<Response>;

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF guard. Session cookies are SameSite=Lax; on top of that every state
 * change must carry an Origin header that matches this app.
 */
function assertSameOrigin(request: NextRequest) {
  if (SAFE_METHODS.has(request.method)) return;
  const site = request.headers.get("sec-fetch-site");
  if (request.headers.get("origin") !== new URL(env().APP_URL).origin || (site && site !== "same-origin")) {
    throw new AppError(403, "BAD_ORIGIN", "This request did not come from the app.");
  }
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof z.ZodError) {
    const fields = fieldErrors(error);
    return NextResponse.json(
      { error: { code: "VALIDATION", message: "Check the highlighted fields.", fields } }, { status: 422 });
  }
  if (error instanceof AppError) {
    return NextResponse.json(
      { error: { code: error.code, message: error.message, fields: error.fields } },
      { status: error.status, headers: error.headers });
  }
  console.error("Unhandled API error", error);
  return NextResponse.json(
    { error: { code: "INTERNAL", message: "Something went wrong on our side. Try again." } }, { status: 500 });
}

const noStore = (response: Response) => {
  if (!response.headers.has("Cache-Control")) response.headers.set("Cache-Control", "no-store");
  return response;
};

/** Wraps a route handler with origin checks, authentication, role checks and error mapping. */
export function route<A extends Access>(access: A, handler: Handler<A>) {
  return async (request: NextRequest, context: { params: Promise<Params> }): Promise<Response> => {
    try {
      assertSameOrigin(request);
      const token = readSessionToken(request.cookies);
      const user = token ? await resolveSession(token) : null;
      if (access === "admin") {
        // Slows someone trying the admin API without the role, and someone using a stolen admin session.
        await rateLimit(user?.role === "ADMIN" ? `admin-api:${user.id}` : `admin-refused:${clientIp(request)}`, 60, 60);
      }
      if (access !== "public" && !user) throw new AppError(401, "UNAUTHENTICATED", "Log in to continue.");
      if (access === "user") await rateLimit(`api:${user!.id}`, 240, 60);
      if (access === "admin" && user?.role !== "ADMIN") throw new AppError(403, "FORBIDDEN", "You do not have access to this.");
      const params = (await context?.params) ?? {};
      if (Object.values(params).some((value) => !isId(value))) throw notFound();
      return noStore(await handler({ request, params, user } as Context<A>));
    } catch (error) {
      return noStore(errorResponse(error));
    }
  };
}

/** Reads at most `limit` bytes, whatever Content-Length claims. */
export async function readBody(request: Request, limit: number): Promise<Buffer> {
  const tooLarge = () => new AppError(413, "TOO_LARGE", "That upload is too large.");
  if (Number(request.headers.get("content-length") ?? 0) > limit) throw tooLarge();
  if (!request.body) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > limit) throw tooLarge();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function readJson<T extends z.ZodType>(request: Request, schema: T, limit = 256 * 1024): Promise<z.output<T>> {
  const body = await readBody(request, limit);
  let json: unknown;
  try {
    json = JSON.parse(body.toString("utf8"));
  } catch {
    throw new AppError(400, "BAD_JSON", "The request body is not valid JSON.");
  }
  return schema.parse(json);
}

/** The network an address belongs to. One IPv6 customer is given a whole /64, so that counts as one. */
function networkOf(address: string): string {
  const v4 = /^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?$/i.exec(address)?.[1];
  if (v4) return v4;
  if (!isIPv6(address)) return "unknown";
  const [head = "", tail] = address.toLowerCase().split("::");
  const groups = head.split(":").filter(Boolean);
  const missing = tail === undefined ? 0 : 8 - groups.length - tail.split(":").filter(Boolean).length;
  const all = [...groups, ...Array<string>(Math.max(0, missing)).fill("0"), ...(tail ?? "").split(":").filter(Boolean)];
  return all.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":");
}

/**
 * Stands for the caller's network in rate-limit keys. Only the entry written by the
 * outermost trusted proxy counts; anything further left is client-supplied, and with
 * no trusted proxy all of it is, so everyone shares one key. Scrambled, so that no
 * address is stored.
 */
export function clientIp(request: Request): string {
  const { TRUST_PROXY_HOPS: hops, AUTH_SECRET } = env();
  const chain = (request.headers.get("x-forwarded-for") ?? "").split(",").map((part) => part.trim()).filter(Boolean);
  const network = hops > 0 ? networkOf(chain[Math.max(0, chain.length - hops)] ?? "") : "direct";
  return hmacSha256(AUTH_SECRET, `network:${network}`).slice(0, 32);
}

export const ok = (data: unknown = { ok: true }, status = 200) => NextResponse.json(data, { status });
