import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { promoCodes, promoRedemptions, type Product } from "@/db/schema";
import { ApiError } from "@/server/http";

export type PricingLine = {
  productId: number;
  sellerId: number;
  unitPriceCents: number;
  quantity: number;
  title: string;
};

export type PromoSummary = {
  id: number;
  code: string;
  discountType: "percent" | "fixed";
  value: number;
  scope: "platform" | "seller" | "product";
};

export function lineTotal(line: PricingLine): number {
  return Math.max(0, line.unitPriceCents) * Math.max(1, line.quantity);
}

export function subtotalOf(lines: PricingLine[]): number {
  return lines.reduce((sum, line) => sum + lineTotal(line), 0);
}

export function computeCommission(totalCents: number, ratePercent: number): { commissionCents: number; sellerCents: number } {
  const commissionCents = Math.round((totalCents * ratePercent) / 100);
  return { commissionCents, sellerCents: Math.max(0, totalCents - commissionCents) };
}

export async function findPromo(code: string) {
  const normalized = code.trim().toUpperCase();
  const [promo] = await db
    .select()
    .from(promoCodes)
    .where(and(eq(promoCodes.code, normalized), eq(promoCodes.isActive, true)))
    .limit(1);
  return promo ?? null;
}

/** Validates promo code state, limits and product scope. All checks run server side. */
export async function validatePromo(
  promoCode: string,
  userId: number,
  lines: PricingLine[],
  subtotalCents: number,
): Promise<{ promo: NonNullable<Awaited<ReturnType<typeof findPromo>>>; discountCents: number }> {
  const promo = await findPromo(promoCode);
  if (!promo) throw new ApiError(404, "promo_not_found", "Промокод не найден или неактивен");
  if (promo.startsAt && promo.startsAt.getTime() > Date.now()) {
    throw new ApiError(400, "promo_not_started", "Промокод ещё не действует");
  }
  if (promo.expiresAt && promo.expiresAt.getTime() < Date.now()) {
    throw new ApiError(400, "promo_expired", "Срок действия промокода истёк");
  }
  if (promo.maxUses > 0 && promo.usedCount >= promo.maxUses) {
    throw new ApiError(400, "promo_limit", "Лимит использований промокода исчерпан");
  }
  if (subtotalCents < promo.minOrderCents) {
    throw new ApiError(400, "promo_min_order", "Сумма заказа меньше минимальной для промокода");
  }

  const usedRows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(promoRedemptions)
    .where(and(eq(promoRedemptions.promoCodeId, promo.id), eq(promoRedemptions.userId, userId)));
  const count = Number(usedRows[0]?.count ?? 0);
  if (count >= promo.perUserLimit) {
    throw new ApiError(400, "promo_user_limit", "Вы уже использовали этот промокод");
  }

  let applies = false;
  if (promo.productId) {
    applies = lines.some((line) => line.productId === promo.productId);
  } else if (promo.ownerId) {
    applies = lines.some((line) => line.sellerId === promo.ownerId);
  } else {
    applies = true;
  }
  if (!applies) throw new ApiError(400, "promo_not_applicable", "Промокод не применим к текущим товарам");

  const discountCents =
    promo.discountType === "percent"
      ? Math.min(subtotalCents, Math.round((subtotalCents * promo.value) / 100))
      : Math.min(subtotalCents, promo.value);

  return { promo, discountCents };
}

export function promoScope(promo: { ownerId: number | null; productId: number | null }): PromoSummary["scope"] {
  if (promo.productId) return "product";
  if (promo.ownerId) return "seller";
  return "platform";
}

export function discountForProduct(product: Pick<Product, "priceCents" | "oldPriceCents">): number {
  if (!product.oldPriceCents || product.oldPriceCents <= product.priceCents) return 0;
  return Math.round(100 - (product.priceCents / product.oldPriceCents) * 100);
}

export function formatMoney(cents: number, currency = "RUB"): string {
  const value = cents / 100;
  const symbol = currency === "RUB" ? "₽" : currency === "USD" ? "$" : currency;
  return `${value.toLocaleString("ru-RU", { minimumFractionDigits: value % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })} ${symbol}`;
}
