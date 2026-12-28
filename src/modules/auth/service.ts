import "server-only";
import type { ChallengePurpose, UserRole } from "@/generated/prisma/client";
import { audit } from "@/lib/audit";
import { sha256 } from "@/lib/crypto";
import { getDb, uniqueViolation } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { accountExistsMail, passwordChangedMail, registrationCodeMail, resetCodeMail, sendInBackground, sendMail } from "@/modules/mail/send";
import { resendChallenge, startChallenge, verifyChallenge } from "./challenge";
import type { SignIn } from "./flow-cookie";
import { hashPassword, verifyPassword } from "./password";
import { renewSession, requireRecentLogin, type SessionUser } from "./session";

const suspended = () => new AppError(403, "SUSPENDED", "This account is suspended. Contact support.");

/** The same minimum as "npm run admin:password" and "npm run admin:bootstrap". */
const ADMIN_PASSWORD_LENGTH = 14;
const tooShort = (role: UserRole, password: string) => role === "ADMIN" && password.length < ADMIN_PASSWORD_LENGTH;
function assertLongEnough(role: UserRole, password: string, field: string): void {
  if (!tooShort(role, password)) return;
  const message = `An admin password needs at least ${ADMIN_PASSWORD_LENGTH} characters`;
  throw new AppError(422, "VALIDATION", `${message}.`, { [field]: message });
}

/**
 * Starts sign-up. No user row exists until the code is confirmed. The reply is
 * the same for a new and an already registered address.
 */
export async function beginRegistration(input: { name: string; email: string; password: string }): Promise<string> {
  const db = await getDb();
  const [existing, passwordHash] = await Promise.all([
    db.user.findUnique({ where: { email: input.email }, select: { id: true } }),
    hashPassword(input.password),
  ]);
  const { flowToken, code } = await startChallenge({
    purpose: "REGISTER", email: input.email, issue: !existing, pendingName: input.name, pendingPasswordHash: existing ? undefined : passwordHash,
  });
  await sendMail(code ? registrationCodeMail(input.email, code) : accountExistsMail(input.email));
  return flowToken;
}

export async function completeRegistration(flowToken: string | undefined, code: string): Promise<SignIn> {
  const flow = await verifyChallenge(flowToken, "REGISTER", code);
  const db = await getDb();
  try {
    const user = await db.user.create({
      data: { email: flow.email, name: flow.pendingName ?? "", passwordHash: flow.pendingPasswordHash, emailVerifiedAt: new Date() },
      select: { id: true },
    });
    return { userId: user.id, email: flow.email };
  } catch (error) {
    if (uniqueViolation(error)) throw new AppError(409, "ACCOUNT_EXISTS", "This email already has an account. Log in instead.");
    throw error;
  }
}

export async function resendCode(flowToken: string | undefined, purpose: ChallengePurpose, deviceFor: (email: string) => string | undefined): Promise<void> {
  const { email, code } = await resendChallenge(flowToken, purpose, deviceFor);
  if (purpose === "REGISTER") await sendMail(code ? registrationCodeMail(email, code) : accountExistsMail(email));
  else if (code) sendInBackground(resetCodeMail(email, code));
}

/**
 * `device` comes from knownDevice(): a browser that has logged in to this address before is limited on its own.
 * Usernames and emails share these limits and can never be the same text, because a username has no @.
 */
async function checkLogin(identity: { email: string } | { adminUsername: string }, password: string, ip: string, device?: string): Promise<SignIn> {
  const byEmail = "email" in identity;
  const emailKey = sha256(byEmail ? identity.email : identity.adminUsername);
  // An office or a mobile network shares one address, so a browser we know is not held to what others there do.
  if (device) await rateLimit(`login-device:${device}`, 8, 900);
  else {
    await rateLimit(`login-ip:${ip}`, 50, 900);
    await rateLimit(`login-pair:${emailKey}:${ip}`, 8, 900);
    await rateLimit(`login-email:${emailKey}`, 30, 3600);
  }
  const db = await getDb();
  const user = await db.user.findUnique({ where: identity, select: { id: true, email: true, adminUsername: true, passwordHash: true, status: true, role: true } });
  // verifyPassword does the same work when the account or its password is missing. An admin with a
  // username is refused by email even with the right password, in the same words as a wrong one.
  if (!(await verifyPassword(password, user?.passwordHash)) || !user?.passwordHash || (byEmail && user.adminUsername)) {
    // Not awaited, so the reply takes as long as for any other account.
    if (user?.role === "ADMIN") void audit(db, { action: "admin.login_failed", targetType: "User", targetId: user.id }).catch(() => {});
    throw new AppError(401, "BAD_CREDENTIALS", `The ${byEmail ? "email" : "username"} or password is not right.`);
  }
  if (user.status !== "ACTIVE") throw suspended();
  // An ordinary account that was made an admin may still have a shorter password.
  if (tooShort(user.role, password)) {
    throw new AppError(403, "WEAK_ADMIN_PASSWORD", `This account is an admin now, so its password needs at least ${ADMIN_PASSWORD_LENGTH} characters. ${byEmail ? 'Choose "Forgot your password?" to set a longer one.' : "Set a longer one on the server with: npm run admin:password"}`);
  }
  return { userId: user.id, email: user.email, passwordHash: user.passwordHash, adminUsername: user.adminUsername ?? undefined };
}

/** For customers, and for an admin who has no username yet. */
export const login = (email: string, password: string, ip: string, device?: string) => checkLogin({ email }, password, ip, device);
export const loginAdmin = (username: string, password: string, ip: string, device?: string) => checkLogin({ adminUsername: username }, password, ip, device);

/** An admin with a username gets no code, and the same reply as an unknown address: "npm run admin:password" is their way back in. */
export async function beginPasswordReset(email: string, device?: string): Promise<string> {
  const db = await getDb();
  const user = await db.user.findUnique({ where: { email }, select: { status: true, adminUsername: true } });
  const { flowToken, code } = await startChallenge({ purpose: "RESET_PASSWORD", email, device, issue: user?.status === "ACTIVE" && !user.adminUsername });
  if (code) sendInBackground(resetCodeMail(email, code));
  return flowToken;
}

export async function completePasswordReset(flowToken: string | undefined, code: string, password: string): Promise<SignIn> {
  const db = await getDb();
  const { email } = await verifyChallenge(flowToken, "RESET_PASSWORD", code, async (owner) => {
    const user = await db.user.findUnique({ where: { email: owner }, select: { role: true, status: true, adminUsername: true } });
    if (user?.status !== "ACTIVE") throw suspended();
    // The code was sent before the account got its username.
    if (user.adminUsername) throw new AppError(403, "ADMIN_USERNAME", "This password can only be changed on the server.");
    assertLongEnough(user.role, password, "password");
  });
  const passwordHash = await hashPassword(password);
  const userId = await db.$transaction(async (tx) => {
    const [user] = await tx.user.updateManyAndReturn({ where: { email, status: "ACTIVE", adminUsername: null }, data: { passwordHash }, select: { id: true } });
    if (!user) throw suspended();
    await tx.session.deleteMany({ where: { userId: user.id } });
    await audit(tx, { actorId: user.id, action: "account.password_reset", targetType: "User", targetId: user.id });
    return user.id;
  });
  sendInBackground(passwordChangedMail(email));
  return { userId, email, passwordHash };
}

/** Changes a password from settings, or sets the first one on a Google-only account. Returns the new session token. */
export async function changePassword(user: SessionUser, currentPassword: string, newPassword: string): Promise<string> {
  await rateLimit(`password-change:${user.id}`, 8, 900);
  const db = await getDb();
  const { passwordHash } = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { passwordHash: true } });
  if (!passwordHash) requireRecentLogin(user);
  else if (!(await verifyPassword(currentPassword, passwordHash))) {
    throw new AppError(422, "VALIDATION", "Your current password is not right.", { currentPassword: "Incorrect password" });
  }
  assertLongEnough(user.role, newPassword, "newPassword");
  const newHash = await hashPassword(newPassword);
  const { token } = await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { passwordHash: newHash } });
    await audit(tx, { actorId: user.id, action: "account.password_changed", targetType: "User", targetId: user.id });
    return renewSession(tx, user);
  });
  sendInBackground(passwordChangedMail(user.email));
  return token;
}

/** Removes Google as a way to log in, unless it is the only one. */
export async function disconnectGoogle(user: SessionUser): Promise<void> {
  const db = await getDb();
  await db.$transaction(async (tx) => {
    const { count } = await tx.account.deleteMany({ where: { userId: user.id, provider: "GOOGLE", user: { passwordHash: { not: null } } } });
    if (count === 0) throw new AppError(409, "ONLY_LOGIN", "Google is your only way to log in. Add a password first.");
    await audit(tx, { actorId: user.id, action: "account.google_unlinked", targetType: "User", targetId: user.id });
  });
}

/** How this person can sign in, and where they are signed in now. */
export async function getSignInDetails(user: { id: string; sessionId: string }) {
  const db = await getDb();
  const { passwordHash, accounts, sessions } = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      passwordHash: true,
      accounts: { where: { provider: "GOOGLE" }, select: { id: true } },
      sessions: { where: { expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: "desc" }, select: { id: true, userAgent: true, lastSeenAt: true, createdAt: true } },
    },
  });
  return {
    hasPassword: passwordHash !== null,
    google: accounts.length > 0,
    sessions: sessions.map(({ id, ...session }) => ({ ...session, current: id === user.sessionId })),
  };
}
