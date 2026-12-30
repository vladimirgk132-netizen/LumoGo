import { eq } from "drizzle-orm";
import { db } from "@/db";
import { platformSettings } from "@/db/schema";
import { config } from "@/server/config";

export type PlatformConfig = {
  commissionPercent: number;
  minOrderCents: number;
  maxFileMb: number;
  registration: "open" | "review";
  currency: "RUB";
  aiModerationEnabled: boolean;
  referralRewardPoints: number;
  promoEnabled: boolean;
  announcement: { enabled: boolean; text: string };
  maintenance: boolean;
};

const DEFAULTS: PlatformConfig = {
  commissionPercent: config.defaultCommissionPercent,
  minOrderCents: 0,
  maxFileMb: config.maxFileSizeMb,
  registration: "open",
  currency: "RUB",
  aiModerationEnabled: true,
  referralRewardPoints: 50,
  promoEnabled: true,
  announcement: { enabled: false, text: "" },
  maintenance: false,
};

const CACHE = new Map<string, { value: unknown; expiresAt: number }>();

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const cached = CACHE.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value as T;
  try {
    const [row] = await db.select().from(platformSettings).where(eq(platformSettings.key, key)).limit(1);
    if (!row) return fallback;
    CACHE.set(key, { value: row.value, expiresAt: Date.now() + 5000 });
    return row.value as T;
  } catch {
    return fallback;
  }
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await db
    .insert(platformSettings)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({ target: platformSettings.key, set: { value, updatedAt: new Date() } });
  CACHE.delete(key);
}

export async function getPlatformConfig(): Promise<PlatformConfig> {
  const stored = await getSetting<Partial<PlatformConfig>>("platform", {});
  return { ...DEFAULTS, ...stored };
}

export async function savePlatformConfig(patch: Partial<PlatformConfig>): Promise<PlatformConfig> {
  const current = await getPlatformConfig();
  const next = { ...current, ...patch };
  await setSetting("platform", next);
  return next;
}

export async function commissionRateForSeller(override: string | null): Promise<number> {
  if (override !== null) {
    const parsed = Number(override);
    if (Number.isFinite(parsed)) return parsed;
  }
  const platform = await getPlatformConfig();
  return platform.commissionPercent;
}
