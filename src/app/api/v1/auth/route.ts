import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { referralClicks, referrals, sellerProfiles, userRoles, users } from "@/db/schema";
import { config } from "@/server/config";
import { ApiError, fail, handle, ok, rateLimit, clientIp, readJson } from "@/server/http";
import {
  clearSessionCookie,
  createSessionToken,
  getSessionUserFromRequest,
  loadUser,
  sessionCookie,
  type Role,
} from "@/server/session";
import { verifyTelegramInitData } from "@/server/telegram";
import { getPlatformConfig } from "@/server/settings";
import { notify } from "@/server/notifications";

export const dynamic = "force-dynamic";

function randomReferralCode(): string {
  return `LG${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

async function upsertTelegramUser(payload: {
  telegramId: number;
  username?: string;
  firstName?: string;
  lastName?: string;
  photoUrl?: string;
  languageCode?: string;
  referredByCode?: string | null;
}) {
  const [existing] = await db
    .select()
    .from(users)
    .where(eq(users.telegramId, String(payload.telegramId)))
    .limit(1);

  if (existing) {
    await db
      .update(users)
      .set({
        username: payload.username ?? existing.username,
        firstName: payload.firstName ?? existing.firstName,
        lastName: payload.lastName ?? existing.lastName,
        photoUrl: payload.photoUrl ?? existing.photoUrl,
        languageCode: payload.languageCode ?? existing.languageCode,
        lastSeenAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(users.id, existing.id));
    if (existing.status === "blocked") throw new ApiError(403, "account_blocked", "Аккаунт заблокирован");
    return existing;
  }

  const platform = await getPlatformConfig();
  let referrerId: number | null = null;
  if (payload.referredByCode) {
    const [referrer] = await db.select().from(users).where(eq(users.referralCode, payload.referredByCode)).limit(1);
    if (referrer && referrer.id) referrerId = referrer.id;
  }

  const [created] = await db
    .insert(users)
    .values({
      telegramId: String(payload.telegramId),
      username: payload.username,
      firstName: payload.firstName,
      lastName: payload.lastName,
      photoUrl: payload.photoUrl,
      languageCode: payload.languageCode ?? "ru",
      referralCode: randomReferralCode(),
      referredById: referrerId,
      testBalancePoints: 100,
    })
    .returning();

  await db.insert(userRoles).values({ userId: created.id, role: "buyer" }).onConflictDoNothing();
  if (referrerId) {
    await db
      .insert(referrals)
      .values({ referrerId, refereeId: created.id, status: "registered", rewardPoints: platform.referralRewardPoints })
      .onConflictDoNothing();
    await notify({
      userId: referrerId,
      type: "system",
      title: "Новый реферал",
      body: "По вашей ссылке зарегистрировался новый пользователь.",
      link: "/profile",
    });
  }
  await notify({
    userId: created.id,
    type: "system",
    title: "Добро пожаловать в LumoGo",
    body: "Исследуйте каталог цифровых товаров и услуг.",
    link: "/",
  });
  return created;
}

export async function GET(req: Request) {
  return handle(async () => {
    const user = await getSessionUserFromRequest(req);
    if (!user) return fail(401, "unauthorized", "Требуется авторизация");
    return ok({ user, botUsername: config.botUsername, devLoginAvailable: config.devLogin });
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    const body = await readJson<{
      action: "telegram" | "dev" | "logout" | "email";
      initData?: string;
      role?: Role;
      startParam?: string;
      email?: string;
      password?: string;
      name?: string;
      language?: string;
    }>(req);
    rateLimit(`auth:${clientIp(req)}`, 40, 60_000);

    if (body.action === "logout") {
      return new Response(JSON.stringify({ ok: true, data: { loggedOut: true } }), {
        headers: { "Content-Type": "application/json", "Set-Cookie": clearSessionCookie() },
      });
    }

    if (body.action === "telegram") {
      const verification = verifyTelegramInitData(body.initData ?? "");
      if (!verification.ok) {
        return fail(401, verification.error, "Не удалось подтвердить подпись Telegram");
      }
      const user = await upsertTelegramUser({
        telegramId: verification.user.id,
        username: verification.user.username,
        firstName: verification.user.first_name,
        lastName: verification.user.last_name,
        photoUrl: verification.user.photo_url,
        languageCode: verification.user.language_code,
        referredByCode: body.startParam ?? null,
      });
      return new Response(JSON.stringify({ ok: true, data: { user: await loadUser(user.id) } }), {
        headers: { "Content-Type": "application/json", "Set-Cookie": sessionCookie(createSessionToken(user.id)) },
      });
    }

    if (body.action === "email") {
      const email = (body.email ?? "").trim().toLowerCase();
      if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        throw new ApiError(400, "invalid_email", "Некорректный e-mail");
      }
      const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      if (existing) {
        if (existing.passwordHash) {
          if (!body.password) throw new ApiError(400, "password_required", "Введите пароль");
          if (existing.passwordHash !== crypto.createHash("sha256").update(body.password).digest("hex")) {
            throw new ApiError(401, "invalid_credentials", "Неверный пароль");
          }
        }
        return new Response(JSON.stringify({ ok: true, data: { user: await loadUser(existing.id) } }), {
          headers: { "Content-Type": "application/json", "Set-Cookie": sessionCookie(createSessionToken(existing.id)) },
        });
      }
      const [created] = await db
        .insert(users)
        .values({
          email,
          firstName: body.name ?? null,
          passwordHash: body.password ? crypto.createHash("sha256").update(body.password).digest("hex") : null,
          languageCode: body.language ?? "ru",
          referralCode: randomReferralCode(),
          testBalancePoints: 100,
        })
        .returning();
      await db.insert(userRoles).values({ userId: created.id, role: "buyer" }).onConflictDoNothing();
      return new Response(JSON.stringify({ ok: true, data: { user: await loadUser(created.id) } }), {
        headers: { "Content-Type": "application/json", "Set-Cookie": sessionCookie(createSessionToken(created.id)) },
      });
    }

    if (body.action === "dev") {
      if (!config.devLogin) return fail(403, "forbidden", "Dev-вход отключён");
      const role = body.role ?? "buyer";
      const seedKey = `dev_${role}`;
      const [existing] = await db.select().from(users).where(eq(users.telegramId, seedKey)).limit(1);
      let user = existing;
      if (!user) {
        const [created] = await db
          .insert(users)
          .values({
            telegramId: seedKey,
            username: `dev_${role}`,
            firstName: role === "admin" ? "Admin" : role === "moderator" ? "Moderator" : role === "seller" ? "Seller" : "Buyer",
            languageCode: body.language ?? "ru",
            referralCode: randomReferralCode(),
            testBalancePoints: 500,
          })
          .returning();
        await db.insert(userRoles).values({ userId: created.id, role }).onConflictDoNothing();
        if (role === "seller" || role === "admin") {
          await db
            .insert(sellerProfiles)
            .values({
              userId: created.id,
              displayName: role === "admin" ? "LumoGo Demo Store" : "Dev Seller Store",
              slug: `dev-${role}-${created.id}`,
              about: "Демонстрационный магазин платформы LumoGo.",
              status: "approved",
            })
            .onConflictDoNothing();
        }
        user = created;
      } else {
        await db.insert(userRoles).values({ userId: user.id, role }).onConflictDoNothing();
        if (role === "seller" || role === "admin") {
          const [seller] = await db.select().from(sellerProfiles).where(eq(sellerProfiles.userId, user.id)).limit(1);
          if (!seller) {
            await db.insert(sellerProfiles).values({
              userId: user.id,
              displayName: "Dev Seller Store",
              slug: `dev-${role}-${user.id}`,
              status: "approved",
            });
          }
        }
      }
      return new Response(JSON.stringify({ ok: true, data: { user: await loadUser(user.id), dev: true } }), {
        headers: { "Content-Type": "application/json", "Set-Cookie": sessionCookie(createSessionToken(user.id)) },
      });
    }

    throw new ApiError(400, "unknown_action", "Неизвестное действие авторизации");
  });
}

export async function PUT(req: Request) {
  return handle(async () => {
    // referral click tracking (anti-abuse: single ip+code per minute)
    const url = new URL(req.url);
    const code = url.searchParams.get("code");
    if (!code) throw new ApiError(400, "code_required", "Код не передан");
    const ip = clientIp(req);
    rateLimit(`refclick:${ip}:${code}`, 2, 60_000);
    await db.insert(referralClicks).values({ code, ip, userAgent: req.headers.get("user-agent")?.slice(0, 200) });
    return ok({ tracked: true });
  });
}
