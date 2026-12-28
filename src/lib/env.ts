import "server-only";
import { z } from "zod";

const blankToUndefined = (value: unknown) => (value === "" ? undefined : value);
const optional = z.preprocess(blankToUndefined, z.string().optional());

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_URL: z.url().transform((url) => url.replace(/\/$/, "")),
  /** Optional in Cloudflare Workers when the HYPERDRIVE binding supplies the database connection. */
  DATABASE_URL: optional,
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
  /** The last part of the admin address, /admin/{secret}. Without a valid one there are no admin pages: see env(). */
  ADMIN_ROUTE_SECRET: optional,
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(1),
  MAIL_TRANSPORT: z.enum(["smtp", "file", "resend"]).default("smtp"),
  MAIL_FROM: z.string().default("PakkaBill <no-reply@example.com>"),
  SUPPORT_EMAIL: z.preprocess(blankToUndefined, z.email().optional()),
  RESEND_API_KEY: optional,
  SMTP_HOST: optional,
  SMTP_PORT: z.coerce.number().int().default(587),
  SMTP_USER: optional,
  SMTP_PASSWORD: optional,
  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,
  RAZORPAY_KEY_ID: optional,
  RAZORPAY_KEY_SECRET: optional,
  RAZORPAY_PLAN_ID: optional,
  RAZORPAY_WEBHOOK_SECRET: optional,
  /** Test hook: points the Razorpay client at a local stand-in. Localhost only. */
  RAZORPAY_API_BASE: z.preprocess(blankToUndefined, z.url().default("https://api.razorpay.com/v1")),
}).superRefine((env, ctx) => {
  const local = isLocalUrl(env.APP_URL);
  if (env.MAIL_TRANSPORT === "file" && !local) {
    ctx.addIssue({ code: "custom", path: ["MAIL_TRANSPORT"], message: "file transport is for localhost only" });
  }
  if (env.RAZORPAY_API_BASE !== "https://api.razorpay.com/v1" && !(local && isLocalUrl(env.RAZORPAY_API_BASE))) {
    ctx.addIssue({ code: "custom", path: ["RAZORPAY_API_BASE"], message: "may only be overridden on localhost" });
  }
  if (env.TRUST_PROXY_HOPS === 0 && !local) {
    ctx.addIssue({ code: "custom", path: ["TRUST_PROXY_HOPS"], message: "0 is for localhost only. Put a proxy in front that sets X-Forwarded-For, and count it here" });
  }
  if (env.NODE_ENV === "production" && !local && !env.APP_URL.startsWith("https://")) {
    ctx.addIssue({ code: "custom", path: ["APP_URL"], message: "must use https in production" });
  }
});

function isLocalUrl(url: string): boolean {
  return ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);
}

export type Env = z.infer<typeof schema>;
let cached: Env | undefined;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    // Names and reasons only. Values are never printed.
    const problems = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
    throw new Error(`Invalid environment configuration. ${problems}`);
  }
  const { ADMIN_ROUTE_SECRET: adminKey, AUTH_SECRET } = parsed.data;
  if (adminKey && (!/^[\w-]{32,128}$/.test(adminKey) || adminKey === AUTH_SECRET)) {
    // A mistake in this one must not stop customers from logging in, so only the admin pages go off.
    console.error("The admin pages are off. ADMIN_ROUTE_SECRET must be 32 to 128 letters, digits, hyphens or underscores, and must not repeat AUTH_SECRET.");
    delete parsed.data.ADMIN_ROUTE_SECRET;
  }
  return (cached = parsed.data);
}

/** Tests change process.env and need the cache dropped. */
export const resetEnvCache = () => { cached = undefined; };

export const googleConfigured = () => Boolean(env().GOOGLE_CLIENT_ID && env().GOOGLE_CLIENT_SECRET);
export const razorpayConfigured = () => {
  const e = env();
  return Boolean(e.RAZORPAY_KEY_ID && e.RAZORPAY_KEY_SECRET && e.RAZORPAY_PLAN_ID && e.RAZORPAY_WEBHOOK_SECRET);
};
