import "server-only";
import { CodeChallengeMethod, OAuth2Client } from "google-auth-library";
import { createHash } from "node:crypto";
import type { UserStatus } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { randomToken, safeEqual } from "@/lib/crypto";
import { getDb, uniqueViolation } from "@/lib/db";
import { env, googleConfigured } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { googleLinkedMail, sendInBackground } from "@/modules/mail/send";

export interface GoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
  /** Google Workspace domain, when the account belongs to one. */
  hostedDomain?: string;
}

/** Per-attempt secrets, held in an HttpOnly cookie until the callback. */
export interface OAuthAttempt { state: string; nonce: string; verifier: string; next: string; link: boolean }

function client(): OAuth2Client {
  if (!googleConfigured()) throw new AppError(503, "GOOGLE_NOT_CONFIGURED", "Google sign-in is not set up yet.");
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, APP_URL } = env();
  return new OAuth2Client({ clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET, redirectUri: `${APP_URL}/api/auth/google/callback` });
}

export function beginGoogle(next: string, link: boolean): { url: string; attempt: OAuthAttempt } {
  const attempt = { state: randomToken(24), nonce: randomToken(24), verifier: randomToken(48), next, link };
  const url = client().generateAuthUrl({
    scope: ["openid", "email", "profile"],
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge: createHash("sha256").update(attempt.verifier).digest("base64url"),
    code_challenge_method: CodeChallengeMethod.S256,
    prompt: "select_account",
  });
  return { url, attempt };
}

/** Exchanges the code and verifies the ID token's signature, audience, issuer, expiry and nonce. */
export async function finishGoogle(code: string, state: string, attempt: OAuthAttempt): Promise<GoogleProfile> {
  if (!safeEqual(state, attempt.state)) throw new AppError(400, "BAD_STATE", "That sign-in attempt has expired. Try again.");
  const oauth = client();
  const { tokens } = await oauth.getToken({ code, codeVerifier: attempt.verifier });
  if (!tokens.id_token) throw new AppError(502, "GOOGLE_FAILED", "Google did not confirm your identity.");
  const ticket = await oauth.verifyIdToken({ idToken: tokens.id_token, audience: env().GOOGLE_CLIENT_ID });
  const claims = ticket.getPayload();
  if (!claims?.sub || !claims.email || !claims.nonce || !safeEqual(claims.nonce, attempt.nonce)) {
    throw new AppError(502, "GOOGLE_FAILED", "Google did not confirm your identity.");
  }
  return {
    sub: claims.sub,
    email: claims.email.toLowerCase(),
    emailVerified: claims.email_verified === true,
    name: claims.name?.slice(0, 80) || claims.email.split("@")[0]!,
    hostedDomain: claims.hd,
  };
}

/** Google is the authority for gmail.com and for Workspace domains, not for other addresses. */
const googleOwnsAddress = (profile: GoogleProfile) => profile.email.endsWith("@gmail.com") || Boolean(profile.hostedDomain);

/** An admin with a username logs in with that only, so Google is neither a way in nor something to connect. */
function assertGoogleAllowed(user: { status: UserStatus; adminUsername: string | null }): void {
  if (user.status !== "ACTIVE") throw new AppError(403, "SUSPENDED", "This account is suspended. Contact support.");
  if (user.adminUsername) throw new AppError(403, "GOOGLE_NOT_ALLOWED", "Google cannot be used with that account.");
}

/**
 * Finds, links or creates the account for a verified Google identity.
 * Accounts are matched on Google's stable subject id. Matching on email happens
 * only when Google is the authority for that address.
 */
export async function resolveGoogleUser(profile: GoogleProfile, linkTo?: string): Promise<{ userId: string; created: boolean }> {
  if (!profile.emailVerified) {
    throw new AppError(403, "GOOGLE_UNVERIFIED", "Google has not verified this email address, so it cannot be used here.");
  }
  const db = await getDb();
  const identity = { provider: "GOOGLE" as const, providerAccountId: profile.sub };
  const account = await db.account.findUnique({
    where: { provider_providerAccountId: identity }, include: { user: { select: { status: true, adminUsername: true } } },
  });
  if (account) {
    if (linkTo && account.userId !== linkTo) throw new AppError(409, "GOOGLE_IN_USE", "That Google account is connected to a different user.");
    assertGoogleAllowed(account.user);
    return { userId: account.userId, created: false };
  }

  /** A new way into an existing account: recorded, and its owner is told. */
  const link = async (userId: string) => {
    const { user } = await db.$transaction(async (tx) => {
      await audit(tx, { actorId: userId, action: "account.google_linked", targetType: "User", targetId: userId });
      return tx.account.create({ data: { ...identity, userId }, select: { user: { select: { email: true } } } });
    });
    sendInBackground(googleLinkedMail(user.email));
    return { userId, created: false };
  };

  try {
    const existing = await db.user.findUnique({ where: linkTo ? { id: linkTo } : { email: profile.email }, select: { id: true, status: true, adminUsername: true } });
    if (existing) {
      assertGoogleAllowed(existing);
      if (!linkTo && !googleOwnsAddress(profile)) {
        throw new AppError(409, "LINK_REQUIRED", "This email already has a password. Log in with it, then connect Google in Settings.");
      }
      return await link(existing.id);
    }
    const user = await db.user.create({
      data: { email: profile.email, name: profile.name, emailVerifiedAt: new Date(), accounts: { create: identity } }, select: { id: true },
    });
    return { userId: user.id, created: true };
  } catch (error) {
    if (!uniqueViolation(error)) throw error;
    // Another request created or linked it first, or this user already has a Google account.
    const winner = await db.account.findUnique({ where: { provider_providerAccountId: identity }, select: { userId: true } });
    if (winner && (!linkTo || winner.userId === linkTo)) return { userId: winner.userId, created: false };
    throw new AppError(409, "GOOGLE_IN_USE", "A different Google account is already connected.");
  }
}
