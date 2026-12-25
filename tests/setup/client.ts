import { NextRequest } from "next/server";
import { outbox, latestCode } from "./mail";

type RouteHandler = (request: NextRequest, context: { params: Promise<Record<string, string>> }) => Promise<Response>;
interface CallOptions {
  method?: string;
  path?: string;
  body?: unknown;
  raw?: Uint8Array<ArrayBuffer> | string;
  headers?: Record<string, string | null>;
  params?: Record<string, string>;
}

/** A browser stand-in: keeps cookies between calls and sends a same-origin Origin header. */
export class TestClient {
  readonly cookies = new Map<string, string>();
  constructor(readonly ip = "203.0.113.10") {}

  async call(handler: RouteHandler, options: CallOptions = {}) {
    const headers = new Headers({ origin: "http://localhost:3000", "x-forwarded-for": this.ip });
    if (this.cookies.size) headers.set("cookie", [...this.cookies].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("; "));
    for (const [key, value] of Object.entries(options.headers ?? {})) {
      if (value === null) headers.delete(key);
      else headers.set(key, value);
    }
    const body = options.raw ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
    const method = options.method ?? (body === undefined ? "GET" : "POST");
    const request = new NextRequest(`http://localhost:3000${options.path ?? "/api"}`, { method, headers, body });
    const response = await handler(request, { params: Promise.resolve(options.params ?? {}) });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair = "", ...attributes] = cookie.split(";");
      const name = pair.slice(0, pair.indexOf("="));
      if (attributes.some((attribute) => /max-age=0$/i.test(attribute.trim()))) this.cookies.delete(name);
      else this.cookies.set(name, decodeURIComponent(pair.slice(pair.indexOf("=") + 1)));
    }
    const type = response.headers.get("content-type") ?? "";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- responses are asserted field by field
    const json: any = type.includes("application/json") ? await response.clone().json() : undefined;
    return { status: response.status, json, response };
  }
}

export const PASSWORD = "correct horse battery";

export async function register(email: string, client = new TestClient()): Promise<TestClient> {
  const { POST: begin } = await import("@/app/api/auth/register/route");
  const { POST: verify } = await import("@/app/api/auth/verify/route");
  const started = await client.call(begin, { body: { name: "Asha Rao", email, password: PASSWORD } });
  if (started.status !== 202) throw new Error(`register failed: ${JSON.stringify(started.json)}`);
  const verified = await client.call(verify, { body: { code: latestCode(email) } });
  if (verified.status !== 200) throw new Error(`verify failed: ${JSON.stringify(verified.json)}`);
  return client;
}
export { outbox, latestCode };
