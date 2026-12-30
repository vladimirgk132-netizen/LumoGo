import crypto from "node:crypto";
import { config } from "@/server/config";

export type TelegramUserPayload = {
  id: number;
  first_name?: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  language_code?: string;
  is_premium?: boolean;
};

/**
 * Verifies Telegram Mini App `initData` (section "Authorization").
 * secret_key = HMAC_SHA256("WebAppData", bot_token)
 * expected hash = HMAC_SHA256(secret_key, data_check_string)
 */
export function verifyTelegramInitData(
  initData: string,
): { ok: true; user: TelegramUserPayload; authDate: number } | { ok: false; error: string } {
  if (!config.botToken) return { ok: false, error: "bot_token_not_configured" };
  if (!initData) return { ok: false, error: "init_data_missing" };

  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) return { ok: false, error: "hash_missing" };

  const pairs: string[] = [];
  for (const [key, value] of params.entries()) {
    if (key === "hash" || key === "signature") continue;
    pairs.push(`${key}=${value}`);
  }
  pairs.sort();
  const dataCheckString = pairs.join("\n");

  const secretKey = crypto.createHmac("sha256", "WebAppData").update(config.botToken).digest();
  const computed = crypto.createHmac("sha256", secretKey).update(dataCheckString).digest("hex");
  if (computed !== hash) return { ok: false, error: "signature_mismatch" };

  const authDate = Number(params.get("auth_date") ?? 0);
  if (!authDate) return { ok: false, error: "auth_date_missing" };
  const age = Math.floor(Date.now() / 1000) - authDate;
  if (age > config.initDataTtlSeconds) return { ok: false, error: "init_data_expired" };

  const rawUser = params.get("user");
  if (!rawUser) return { ok: false, error: "user_missing" };
  let user: TelegramUserPayload;
  try {
    user = JSON.parse(rawUser) as TelegramUserPayload;
  } catch {
    return { ok: false, error: "user_invalid" };
  }
  if (!user?.id) return { ok: false, error: "user_id_missing" };

  return { ok: true, user, authDate };
}

export function telegramDeepLink(startParam?: string): string {
  const base = `https://t.me/${config.botUsername}`;
  return startParam ? `${base}?start=${startParam}` : base;
}

/** Sends a message to a Telegram chat. Returns false when Telegram is not configured/unavailable. */
export async function sendTelegramMessage(chatId: number | string, text: string): Promise<boolean> {
  if (!config.botToken) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${config.botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
