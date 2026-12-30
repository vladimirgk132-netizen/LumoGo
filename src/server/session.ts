import crypto from "node:crypto";
import { cookies } from "next/headers";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { sellerProfiles, userRoles, users } from "@/db/schema";
import { config } from "@/server/config";

export const SESSION_COOKIE = "lumogo_session";
export type Role = "buyer" | "seller" | "moderator" | "admin";

export type SessionUser = {
  id: number;
  telegramId: string | null;
  username: string | null;
  firstName: string | null;
  lastName: string | null;
  photoUrl: string | null;
  email: string | null;
  languageCode: string;
  status: "active" | "blocked" | "limited";
  statusReason: string | null;
  roles: Role[];
  referralCode: string;
  testBalancePoints: number;
  notificationSettings: Record<string, boolean>;
  createdAt: string;
  seller: {
    id: number;
    displayName: string;
    slug: string;
    status: string;
    commissionOverride: string | null;
  } | null;
};

function sign(value: string): string {
  return crypto.createHmac("sha256", config.sessionSecret).update(value).digest("base64url");
}

export function createSessionToken(userId: number): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, iat: Math.floor(Date.now() / 1000) }),
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifySessionToken(token: string | undefined | null): number | null {
  if (!token) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = sign(payload);
  if (
    expected.length !== signature.length ||
    !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature))
  ) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      uid: number;
      iat: number;
    };
    if (Math.floor(Date.now() / 1000) - parsed.iat > config.sessionTtlSeconds) return null;
    return parsed.uid;
  } catch {
    return null;
  }
}

function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

/** Resolves the current user from an incoming API request (no trusted client data). */
export async function getSessionUserFromRequest(req: Request): Promise<SessionUser | null> {
  const cookieHeader = req.headers.get("cookie");
  const token = readCookie(cookieHeader, SESSION_COOKIE);
  const userId = verifySessionToken(token);
  if (!userId) return null;
  return loadUser(userId);
}

/** Server-component helper (uses next/headers cookie store). */
export async function getCurrentUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const userId = verifySessionToken(store.get(SESSION_COOKIE)?.value);
  if (!userId) return null;
  return loadUser(userId);
}

export async function loadUser(userId: number): Promise<SessionUser | null> {
  const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  if (!row) return null;
  const roles = await db.select().from(userRoles).where(eq(userRoles.userId, userId));
  const roleList = roles.map((r) => r.role) as Role[];
  const [seller] = await db.select().from(sellerProfiles).where(eq(sellerProfiles.userId, userId)).limit(1);

  return {
    id: row.id,
    telegramId: row.telegramId,
    username: row.username,
    firstName: row.firstName,
    lastName: row.lastName,
    photoUrl: row.photoUrl,
    email: row.email,
    languageCode: row.languageCode,
    status: row.status,
    statusReason: row.statusReason,
    roles: roleList.length ? roleList : ["buyer"],
    referralCode: row.referralCode,
    testBalancePoints: row.testBalancePoints,
    notificationSettings: row.notificationSettings,
    createdAt: row.createdAt.toISOString(),
    seller: seller
      ? {
          id: seller.id,
          displayName: seller.displayName,
          slug: seller.slug,
          status: seller.status,
          commissionOverride: seller.commissionOverride,
        }
      : null,
  };
}

export function hasRole(user: SessionUser | null, ...roles: Role[]): boolean {
  if (!user) return false;
  if (user.status === "blocked") return false;
  if (user.roles.includes("admin")) return true;
  return roles.some((role) => user.roles.includes(role));
}

export async function setUserRoles(userId: number, roles: Role[]): Promise<void> {
  await db.delete(userRoles).where(eq(userRoles.userId, userId));
  if (roles.length) {
    await db
      .insert(userRoles)
      .values(roles.map((role) => ({ userId, role })))
      .onConflictDoNothing();
  }
}

export async function usersHaveRoles(userIds: number[], role: Role): Promise<Set<number>> {
  if (!userIds.length) return new Set();
  const rows = await db
    .select()
    .from(userRoles)
    .where(and(inArray(userRoles.userId, userIds), eq(userRoles.role, role)));
  return new Set(rows.map((r) => r.userId));
}

export function sessionCookie(token: string): string {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${config.sessionTtlSeconds}`,
  ];
  if (process.env.NODE_ENV === "production" && process.env.COOKIE_SECURE === "1") parts.push("Secure");
  return parts.join("; ");
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}
