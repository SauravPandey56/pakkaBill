import "server-only";
import { randomInt } from "node:crypto";
import type { AuthChallenge, ChallengePurpose } from "@/generated/prisma/client";
import { hmacSha256, randomToken, safeEqual, sha256 } from "@/lib/crypto";
import { getDb } from "@/lib/db";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";

export const OTP_TTL_MS = 5 * 60_000;
export const OTP_MAX_ATTEMPTS = 5;
export const RESEND_COOLDOWN_MS = 60_000;
const MAX_SENDS_PER_FLOW = 5;
const FLOW_TTL_MS = 60 * 60_000;

/** Codes are stored only as an HMAC keyed with the server secret and tied to their flow. */
const hashCode = (flowHash: string, code: string) => hmacSha256(env().AUTH_SECRET, `otp:${flowHash}:${code}`);
const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

/** Counts every code sent to an address, across flows. A browser its owner has used before is counted apart from strangers. */
async function limitSends(purpose: ChallengePurpose, email: string, device?: string): Promise<void> {
  const who = `${purpose}:${sha256(email)}:${device ?? "any"}`;
  await rateLimit(`otp-send:${who}`, 6, 3600);
  await rateLimit(`otp-day:${who}`, 15, 86_400);
}

interface StartOptions {
  purpose: ChallengePurpose;
  email: string;
  /** False when there is nothing to verify; the flow then behaves the same but no code can succeed. */
  issue: boolean;
  pendingName?: string;
  pendingPasswordHash?: string;
  /** From knownDevice(). */
  device?: string;
}

/**
 * Starts a flow. The returned token goes into an HttpOnly cookie, so only the
 * browser that asked for the code can use it. Someone who registers your
 * address elsewhere cannot trick you into confirming their password.
 */
export async function startChallenge(options: StartOptions): Promise<{ flowToken: string; code: string | null }> {
  await limitSends(options.purpose, options.email, options.device);
  const db = await getDb();
  const flowToken = randomToken();
  const flowHash = sha256(flowToken);
  const code = options.issue ? newCode() : null;
  const now = Date.now();
  await db.$transaction([
    db.authChallenge.deleteMany({ where: { createdAt: { lt: new Date(now - 24 * FLOW_TTL_MS) } } }),
    db.authChallenge.create({
      data: {
        flowHash,
        purpose: options.purpose,
        email: options.email,
        pendingName: options.pendingName,
        pendingPasswordHash: options.pendingPasswordHash,
        codeHash: code && hashCode(flowHash, code),
        codeExpiresAt: new Date(now + OTP_TTL_MS),
      },
    }),
  ]);
  return { flowToken, code };
}

const flowGone = () => new AppError(410, "FLOW_EXPIRED", "This verification has expired. Start again.");

/** Issues a fresh code for an open flow, no more than once a minute. */
export async function resendChallenge(flowToken: string | undefined, purpose: ChallengePurpose, deviceFor: (email: string) => string | undefined): Promise<{ email: string; code: string | null }> {
  if (!flowToken) throw flowGone();
  const db = await getDb();
  const flowHash = sha256(flowToken);
  const now = Date.now();
  const flow = await db.authChallenge.findUnique({ where: { flowHash } });
  if (!flow || flow.purpose !== purpose || flow.consumedAt || flow.createdAt.getTime() < now - FLOW_TTL_MS || flow.sendCount >= MAX_SENDS_PER_FLOW) {
    throw flowGone();
  }
  const wait = flow.lastSentAt.getTime() + RESEND_COOLDOWN_MS - now;
  const cooldown = (ms: number) => {
    const seconds = Math.max(1, Math.ceil(ms / 1000));
    return new AppError(429, "RESEND_COOLDOWN", `Wait ${seconds} seconds before asking for another code.`, undefined, { "Retry-After": String(seconds) });
  };
  if (wait > 0) throw cooldown(wait);
  await limitSends(purpose, flow.email, deviceFor(flow.email));
  const code = flow.codeHash ? newCode() : null;
  // lastSentAt in the filter makes two simultaneous resends count once.
  const { count } = await db.authChallenge.updateMany({
    where: { id: flow.id, consumedAt: null, lastSentAt: flow.lastSentAt },
    data: {
      codeHash: code && hashCode(flowHash, code),
      codeExpiresAt: new Date(now + OTP_TTL_MS), lastSentAt: new Date(now), attempts: 0, sendCount: { increment: 1 },
    },
  });
  if (count === 0) throw cooldown(RESEND_COOLDOWN_MS);
  return { email: flow.email, code };
}

/**
 * Checks a code. The attempt is counted before the comparison, in one atomic
 * update, so parallel guesses cannot get past the limit. `approve` runs once the code has proven
 * right and before it is used up: if it throws, the same code still works.
 */
export async function verifyChallenge(
  flowToken: string | undefined, purpose: ChallengePurpose, code: string, approve?: (email: string) => Promise<void>,
): Promise<AuthChallenge> {
  if (!flowToken) throw flowGone();
  const db = await getDb();
  const flowHash = sha256(flowToken);
  const open = { flowHash, purpose, consumedAt: null };
  const { count } = await db.authChallenge.updateMany({
    where: { ...open, attempts: { lt: OTP_MAX_ATTEMPTS }, codeExpiresAt: { gt: new Date() } },
    data: { attempts: { increment: 1 } },
  });
  const flow = await db.authChallenge.findFirst({ where: open });
  if (!flow) throw flowGone();
  if (count === 0) {
    throw flow.attempts >= OTP_MAX_ATTEMPTS
      ? new AppError(429, "OTP_LOCKED", "Too many wrong codes. Ask for a new code.")
      : new AppError(410, "OTP_EXPIRED", "That code has expired. Ask for a new code.");
  }
  if (!flow.codeHash || !safeEqual(flow.codeHash, hashCode(flowHash, code))) {
    throw new AppError(422, "OTP_INVALID", "That code is not right. Check the latest email from us.", { code: "Incorrect code" });
  }
  await approve?.(flow.email);
  // A code works once, even if it is submitted twice at the same moment.
  const consumed = await db.authChallenge.updateMany({ where: { id: flow.id, consumedAt: null }, data: { consumedAt: new Date(), pendingPasswordHash: null } });
  if (consumed.count === 0) throw flowGone();
  return flow;
}
