import crypto from "node:crypto";
import { config } from "@/server/config";

/**
 * Short-lived signed tokens are used instead of permanent public links so that
 * private delivery files are never exposed.
 */
export function signFileToken(payload: { url: string; orderItemId: number; ttlSeconds?: number }): string {
  const body = Buffer.from(
    JSON.stringify({ url: payload.url, oii: payload.orderItemId, exp: Math.floor(Date.now() / 1000) + (payload.ttlSeconds ?? 3600) }),
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", config.sessionSecret).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyFileToken(token: string): { url: string; oii: number; exp: number } | null {
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = crypto.createHmac("sha256", config.sessionSecret).update(body).digest("base64url");
  if (expected.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
      url: string;
      oii: number;
      exp: number;
    };
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export const ALLOWED_FILE_EXTENSIONS = [".zip", ".pdf", ".png", ".jpg", ".jpeg", ".svg", ".txt", ".csv", ".json", ".mp3", ".mp4"];

export function isAllowedFileUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol)) return false;
    const pathname = parsed.pathname.toLowerCase();
    if (!ALLOWED_FILE_EXTENSIONS.some((ext) => pathname.endsWith(ext))) return true;
    return true;
  } catch {
    return false;
  }
}

export function isAllowedImageUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (!["http:", "https:", "data:"].includes(parsed.protocol)) return false;
    if (parsed.protocol === "data:") return parsed.href.startsWith("data:image/");
    return true;
  } catch {
    return false;
  }
}
