import "server-only";
import { cookies } from "next/headers";
import { notFound as notFoundPage, redirect } from "next/navigation";
import type { NextResponse } from "next/server";
import { cache } from "react";
import type { UserRole } from "@/generated/prisma/client";
import { SESSION_COOKIE, cookieNameFor } from "@/config/session";
import { audit } from "@/lib/audit";
import { randomToken, safeEqual, sha256 } from "@/lib/crypto";
import { getDb, type Tx } from "@/lib/db";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";

const MINUTE = 60_000;
const DAY = 86_400_000;
const SESSION_DAYS = 30;
/** However much it is used, a session ends this long after the login. */
const SESSION_MAX_DAYS = 90;
/** An admin logs in again after 12 hours. Shorter than TOUCH_AFTER, so use never extends it. */
const ADMIN_SESSION_MS = DAY / 2;
/** Sliding expiry is written at most this often. */
const TOUCH_AFTER = DAY;

export interface SessionUser {
  id: string;
  email: string;
  adminUsername: string | null;
  name: string;
  role: UserRole;
  sessionId: string;
  signedInAt: Date;
}

interface CookieReader { get(name: string): { value: string } | undefined }

const secure = () => env().APP_URL.startsWith("https://");
export const cookieName = (name: string) => cookieNameFor(name, env().APP_URL);
export const cookieOptions = (maxAge: number) =>
  ({ httpOnly: true, secure: secure(), sameSite: "lax", path: "/", maxAge }) as const;

export const readSessionToken = (jar: CookieReader): string | undefined => jar.get(cookieName(SESSION_COOKIE))?.value;

/**
 * Signs someone in. Pass the password hash that was checked: if the password was replaced, or the
 * account suspended, while the login was under way, no session is made.
 * An admin with a username gets one only from the login that checked that username. Every other way
 * in ends here too, so email, a password reset and Google cannot sign that admin in.
 */
export async function createSession(userId: string, userAgent: string | null, checked: { passwordHash?: string; adminUsername?: string } = {}): Promise<string> {
  const db = await getDb();
  const token = randomToken();
  const now = Date.now();
  await db.$transaction(async (tx) => {
    const [user] = await tx.user.updateManyAndReturn({
      where: { id: userId, status: "ACTIVE", passwordHash: checked.passwordHash, adminUsername: checked.adminUsername ?? null }, data: { lastLoginAt: new Date(now) }, select: { role: true },
    });
    if (!user) throw new AppError(401, "BAD_CREDENTIALS", "This account changed while you were logging in. Try again.");
    const admin = user.role === "ADMIN";
    await tx.session.deleteMany({ where: { userId, expiresAt: { lt: new Date(now) } } });
    await tx.session.create({
      data: { userId, tokenHash: sha256(token), userAgent: userAgent?.slice(0, 200), expiresAt: new Date(now + (admin ? ADMIN_SESSION_MS : SESSION_DAYS * DAY)) },
    });
    if (admin) await audit(tx, { actorId: userId, action: "admin.login", targetType: "User", targetId: userId });
  });
  return token;
}

export function setSessionCookie(response: NextResponse, token: string): void {
  response.cookies.set(cookieName(SESSION_COOKIE), token, cookieOptions(SESSION_DAYS * 86_400));
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(cookieName(SESSION_COOKIE), "", cookieOptions(0));
}

/** Returns the user for a cookie value, or null if it is unknown, expired or suspended. */
export async function resolveSession(token: string): Promise<SessionUser | null> {
  const db = await getDb();
  const session = await db.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { select: { id: true, email: true, adminUsername: true, name: true, role: true, status: true } } },
  });
  const now = Date.now();
  if (!session || session.expiresAt.getTime() <= now || session.user.status !== "ACTIVE") return null;
  if (now - session.lastSeenAt.getTime() > TOUCH_AFTER) {
    const expiresAt = new Date(Math.min(now + SESSION_DAYS * DAY, session.createdAt.getTime() + SESSION_MAX_DAYS * DAY));
    await db.session.updateMany({ where: { id: session.id }, data: { lastSeenAt: new Date(now), expiresAt } });
  }
  const { id, email, adminUsername, name, role } = session.user;
  return { id, email, adminUsername, name, role, sessionId: session.id, signedInAt: session.createdAt };
}

export async function revokeSession(token: string) {
  const db = await getDb();
  return db.session.deleteMany({ where: { tokenHash: sha256(token) } });
}

/** Ends every other session and gives this one a new token, so a copied cookie stops working too. */
export async function renewSession(tx: Tx, user: SessionUser): Promise<{ token: string; count: number }> {
  const token = randomToken();
  const { count } = await tx.session.deleteMany({ where: { userId: user.id, id: { not: user.sessionId } } });
  await tx.session.update({ where: { id: user.sessionId }, data: { tokenHash: sha256(token) } });
  return { token, count };
}

/** Adding a new way to log in needs a recent login, so a stolen session cannot be turned into a permanent one. */
export function requireRecentLogin(user: SessionUser, minutes = 15): void {
  if (Date.now() - user.signedInAt.getTime() > minutes * MINUTE) {
    throw new AppError(403, "LOGIN_AGAIN", "To protect your account, log out and log in again first. Then you have 15 minutes to do this.");
  }
}

/** For server components. Cached for the length of one request. */
export const currentUser = cache(async (): Promise<SessionUser | null> => {
  const token = readSessionToken(await cookies());
  return token ? resolveSession(token) : null;
});

export async function requirePageUser(returnTo: string): Promise<SessionUser> {
  return (await currentUser()) ?? redirect(`/login?next=${encodeURIComponent(returnTo)}`);
}

/** Where the admin pages are, or undefined when ADMIN_ROUTE_SECRET is not set. Send it to signed-in admins only. */
export function adminBase(): string | undefined {
  const key = env().ADMIN_ROUTE_SECRET;
  return key && `/admin/${key}`;
}

export type AdminParams = Promise<{ key: string }>;

/** Whether this is the secret part of the admin address. Knowing it opens nothing: every caller also checks who is asking. */
export function isAdminAddress(key: string): boolean {
  const secret = env().ADMIN_ROUTE_SECRET;
  return secret !== undefined && safeEqual(key, secret);
}

/** Who is at the admin address, or null for a visitor. A wrong address, and anyone logged in who is not an admin, get the same 404. */
async function atAdminAddress(params: AdminParams): Promise<SessionUser | null> {
  if (!isAdminAddress((await params).key)) notFoundPage();
  const user = await currentUser();
  return !user || user.role === "ADMIN" ? user : notFoundPage();
}

/** For every admin page. The role in the database is the lock. A visitor is asked to log in. */
export async function requirePageAdmin(params: AdminParams): Promise<SessionUser> {
  return (await atAdminAddress(params)) ?? redirect(`${adminBase()}/login`);
}

/** For the admin login page, which an admin who is already logged in skips. */
export async function requireAdminLogin(params: AdminParams): Promise<void> {
  if (await atAdminAddress(params)) redirect(adminBase()!);
}

/** Only same-site paths are allowed as a post-login destination. */
export function safeNextPath(value: string | null | undefined): string {
  if (!value || !/^\/(?![/\\])/.test(value) || /[\u0000-\u001f\\]/.test(value)) return "/dashboard";
  return value;
}
