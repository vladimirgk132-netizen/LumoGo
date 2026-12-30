import crypto, { randomInt } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  cartItems,
  carts,
  favorites,
  ledgerEntries,
  orderEvents,
  orderItems,
  orders,
  productDeliveryItems,
  productImages,
  productVariants,
  products,
  promoCodes,
  promoRedemptions,
  sellerProfiles,
  type OrderItem,
} from "@/db/schema";
import { ApiError } from "@/server/http";
import { notify } from "@/server/notifications";
import { commissionRateForSeller, getPlatformConfig } from "@/server/settings";
import { computeCommission, subtotalOf, validatePromo, type PricingLine } from "@/server/pricing";
import { signFileToken } from "@/server/files";

export type CartLine = {
  id: number;
  productId: number;
  variantId: number | null;
  title: string;
  variantName: string | null;
  image: string | null;
  deliveryType: string;
  sellerId: number;
  sellerName: string;
  unitPriceCents: number;
  oldPriceCents: number | null;
  quantity: number;
  available: number;
  totalCents: number;
  currency: string;
};

export async function getOrCreateCart(userId: number): Promise<number> {
  const [existing] = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
  if (existing) return existing.id;
  const [created] = await db.insert(carts).values({ userId }).onConflictDoNothing().returning();
  if (created) return created.id;
  const [retry] = await db.select().from(carts).where(eq(carts.userId, userId)).limit(1);
  return retry.id;
}

export async function addToCart(userId: number, productId: number, variantId: number | null, quantity: number) {
  const [product] = await db.select().from(products).where(eq(products.id, productId)).limit(1);
  if (!product || product.deletedAt || product.status !== "approved") {
    throw new ApiError(404, "product_unavailable", "Товар недоступен для покупки");
  }
  let variant = null as typeof productVariants.$inferSelect | null;
  let available = product.stock;
  let price = product.priceCents;
  if (variantId) {
    const [row] = await db
      .select()
      .from(productVariants)
      .where(and(eq(productVariants.id, variantId), eq(productVariants.productId, productId)))
      .limit(1);
    if (!row || !row.isActive) throw new ApiError(404, "variant_unavailable", "Вариант товара недоступен");
    variant = row;
    available = row.stock;
    price = row.priceCents;
  }
  if (available < quantity) throw new ApiError(409, "out_of_stock", "Недостаточно единиц товара на складе");

  const cartId = await getOrCreateCart(userId);
  const [existingItem] = await db
    .select()
    .from(cartItems)
    .where(
      and(
        eq(cartItems.cartId, cartId),
        eq(cartItems.productId, productId),
        variantId ? eq(cartItems.variantId, variantId) : sql`${cartItems.variantId} is null`,
      ),
    )
    .limit(1);

  const nextQty = Math.min(available, (existingItem?.quantity ?? 0) + quantity);
  if (existingItem) {
    await db.update(cartItems).set({ quantity: nextQty }).where(eq(cartItems.id, existingItem.id));
  } else {
    await db.insert(cartItems).values({ cartId, productId, variantId: variant?.id ?? null, quantity: nextQty });
  }
  await db.update(carts).set({ updatedAt: new Date() }).where(eq(carts.id, cartId));
  return { price, available };
}

export async function getCart(userId: number): Promise<{ items: CartLine[]; subtotalCents: number; count: number }> {
  const cartId = await getOrCreateCart(userId);
  const rows = await db
    .select({
      item: cartItems,
      product: products,
      variant: productVariants,
      seller: sellerProfiles,
    })
    .from(cartItems)
    .innerJoin(products, eq(cartItems.productId, products.id))
    .leftJoin(productVariants, eq(cartItems.variantId, productVariants.id))
    .leftJoin(sellerProfiles, eq(products.sellerId, sellerProfiles.id))
    .where(eq(cartItems.cartId, cartId))
    .orderBy(asc(cartItems.id));

  const items: CartLine[] = [];
  for (const row of rows) {
    const images = await db
      .select()
      .from(productImages)
      .where(eq(productImages.productId, row.product.id))
      .orderBy(asc(productImages.sortOrder))
      .limit(1);
    const available = row.variant ? row.variant.stock : row.product.stock;
    const unitPrice = row.variant ? row.variant.priceCents : row.product.priceCents;
    items.push({
      id: row.item.id,
      productId: row.product.id,
      variantId: row.variant?.id ?? null,
      title: row.product.title,
      variantName: row.variant?.name ?? null,
      image: images[0]?.url ?? null,
      deliveryType: row.product.deliveryType,
      sellerId: row.product.sellerId,
      sellerName: row.seller?.displayName ?? "LumoGo",
      unitPriceCents: unitPrice,
      oldPriceCents: row.variant?.oldPriceCents ?? row.product.oldPriceCents,
      quantity: row.item.quantity,
      available,
      totalCents: unitPrice * row.item.quantity,
      currency: row.product.currency,
    });
  }
  return { items, subtotalCents: subtotalOf(items.map(toPricingLine)), count: items.length };
}

function toPricingLine(line: CartLine): PricingLine {
  return {
    productId: line.productId,
    sellerId: line.sellerId,
    unitPriceCents: line.unitPriceCents,
    quantity: line.quantity,
    title: line.title,
  };
}

export async function updateCartItem(userId: number, itemId: number, quantity: number) {
  const cartId = await getOrCreateCart(userId);
  const [row] = await db
    .select({ item: cartItems, product: products, variant: productVariants })
    .from(cartItems)
    .innerJoin(products, eq(cartItems.productId, products.id))
    .leftJoin(productVariants, eq(cartItems.variantId, productVariants.id))
    .where(and(eq(cartItems.id, itemId), eq(cartItems.cartId, cartId)))
    .limit(1);
  if (!row) throw new ApiError(404, "cart_item_not_found", "Позиция корзины не найдена");
  const available = row.variant ? row.variant.stock : row.product.stock;
  if (quantity > available) throw new ApiError(409, "out_of_stock", "Недостаточно единиц товара");
  if (quantity <= 0) {
    await db.delete(cartItems).where(eq(cartItems.id, itemId));
  } else {
    await db.update(cartItems).set({ quantity }).where(eq(cartItems.id, itemId));
  }
}

export async function removeCartItem(userId: number, itemId: number) {
  const cartId = await getOrCreateCart(userId);
  await db.delete(cartItems).where(and(eq(cartItems.id, itemId), eq(cartItems.cartId, cartId)));
}

/* --------------------------------------------------------------- checkout */

export type CheckoutInput = {
  userId: number;
  promoCode?: string;
  idempotencyKey?: string;
  deliveryInfo?: string;
};

export async function checkout(input: CheckoutInput): Promise<{ orderId: number; orderNumber: string; totalCents: number }> {
  if (input.idempotencyKey) {
    const [existing] = await db
      .select()
      .from(orders)
      .where(eq(orders.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existing) {
      return { orderId: existing.id, orderNumber: existing.orderNumber, totalCents: existing.totalCents };
    }
  }

  const cart = await getCart(input.userId);
  if (!cart.items.length) throw new ApiError(400, "cart_empty", "Корзина пуста");

  for (const line of cart.items) {
    if (line.available < line.quantity) {
      throw new ApiError(409, "out_of_stock", `Недостаточно единиц товара «${line.title}»`);
    }
  }

  const lines = cart.items.map(toPricingLine);
  const subtotalCents = subtotalOf(lines);
  const platform = await getPlatformConfig();
  if (subtotalCents < platform.minOrderCents) {
    throw new ApiError(400, "min_order", "Сумма заказа меньше минимальной");
  }

  let discountCents = 0;
  let promoId: number | null = null;
  if (input.promoCode && platform.promoEnabled) {
    const validation = await validatePromo(input.promoCode, input.userId, lines, subtotalCents);
    discountCents = validation.discountCents;
    promoId = validation.promo.id;
  }

  const totalCents = Math.max(0, subtotalCents - discountCents);
  const orderNumber = `LG-${Date.now().toString(36).toUpperCase()}-${randomInt(1000, 9999)}`;
  const commissionRate = await commissionRateForSeller(null);
  const { commissionCents, sellerCents } = computeCommission(totalCents, commissionRate);

  const orderId = await db.transaction(async (tx) => {
    const [order] = await tx
      .insert(orders)
      .values({
        orderNumber,
        userId: input.userId,
        status: "awaiting_payment",
        subtotalCents,
        discountCents,
        totalCents,
        commissionRate: commissionRate.toFixed(2),
        commissionCents,
        sellerEarningsCents: sellerCents,
        promoCodeId: promoId,
        idempotencyKey: input.idempotencyKey ?? null,
        deliveryInfo: input.deliveryInfo,
        paymentStatus: "created",
      })
      .returning();

    const perLineDiscount = lines.length ? Math.floor(discountCents / lines.length) : 0;
    for (let i = 0; i < cart.items.length; i += 1) {
      const line = cart.items[i];
      const lineDiscount = i === cart.items.length - 1 ? discountCents - perLineDiscount * (lines.length - 1) : perLineDiscount;
      const lineTotal = line.totalCents - lineDiscount;
      const { commissionCents: itemCommission, sellerCents: itemSeller } = computeCommission(
        lineTotal,
        commissionRate,
      );
      await tx.insert(orderItems).values({
        orderId: order.id,
        productId: line.productId,
        variantId: line.variantId,
        sellerId: line.sellerId,
        productTitle: line.title,
        variantName: line.variantName,
        productImage: line.image,
        deliveryType: line.deliveryType as OrderItem["deliveryType"],
        quantity: line.quantity,
        unitPriceCents: line.unitPriceCents,
        totalCents: lineTotal,
        discountCents: lineDiscount,
        commissionRate: commissionRate.toFixed(2),
        commissionCents: itemCommission,
        sellerEarningsCents: itemSeller,
        status: "awaiting_payment",
      });
    }

    await tx.insert(orderEvents).values({
      orderId: order.id,
      type: "created",
      actorId: input.userId,
      message: `Заказ ${orderNumber} создан`,
      meta: { subtotalCents, discountCents, totalCents },
    });

    await tx.delete(cartItems).where(eq(cartItems.cartId, await getOrCreateCart(input.userId)));
    return order.id;
  });

  if (promoId) {
    await db
      .update(promoCodes)
      .set({ usedCount: sql`${promoCodes.usedCount} + 1` })
      .where(eq(promoCodes.id, promoId));
    await db.insert(promoRedemptions).values({
      promoCodeId: promoId,
      userId: input.userId,
      orderId,
      discountCents,
    });
  }

  return { orderId, orderNumber, totalCents };
}

/** Reserves stock, delivers content, writes ledger entries and notifies participants. */
export async function markOrderPaid(orderId: number, meta: { transactionId?: number } = {}) {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) throw new ApiError(404, "order_not_found", "Заказ не найден");
  if (["paid_test", "processing", "awaiting_confirmation", "completed"].includes(order.status)) {
    return { alreadyProcessed: true, order };
  }

  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  await db.transaction(async (tx) => {
    for (const item of items) {
      const [product] = item.productId
        ? await tx.select().from(products).where(eq(products.id, item.productId)).limit(1)
        : [];
      if (!product) continue;

      for (let i = 0; i < item.quantity; i += 1) {
        if (item.variantId) {
          await tx
            .update(productVariants)
            .set({ stock: sql`greatest(${productVariants.stock} - 1, 0)` })
            .where(eq(productVariants.id, item.variantId));
        }
        await tx
          .update(products)
          .set({ stock: sql`greatest(${products.stock} - 1, 0)` })
          .where(eq(products.id, product.id));

        if (product.deliveryType === "auto" || product.deliveryType === "code") {
          const [pool] = await tx
            .select()
            .from(productDeliveryItems)
            .where(and(eq(productDeliveryItems.productId, product.id), eq(productDeliveryItems.isUsed, false)))
            .orderBy(asc(productDeliveryItems.id))
            .limit(1);
          if (pool) {
            await tx
              .update(productDeliveryItems)
              .set({ isUsed: true, orderId })
              .where(eq(productDeliveryItems.id, pool.id));
            await tx
              .update(orderItems)
              .set({
                deliveryContent: pool.content,
                deliveredAt: new Date(),
                status: product.deliveryType === "auto" ? "completed" : "awaiting_confirmation",
              })
              .where(eq(orderItems.id, item.id));
          } else {
            await tx.update(orderItems).set({ status: "processing" }).where(eq(orderItems.id, item.id));
          }
        } else if (product.deliveryType === "file") {
          const fileUrl = product.saleTerms?.startsWith("http") ? product.saleTerms : item.deliveryFileUrl;
          const token = fileUrl ? signFileToken({ url: fileUrl, orderItemId: item.id }) : null;
          await tx
            .update(orderItems)
            .set({
              deliveryFileUrl: fileUrl,
              deliveryFileToken: token,
              status: "awaiting_confirmation",
              deliveredAt: new Date(),
            })
            .where(eq(orderItems.id, item.id));
        } else {
          await tx.update(orderItems).set({ status: "processing" }).where(eq(orderItems.id, item.id));
        }
      }

      await tx
        .update(products)
        .set({ salesCount: sql`${products.salesCount} + ${item.quantity}` })
        .where(eq(products.id, product.id));
      await tx
        .update(sellerProfiles)
        .set({ salesCount: sql`${sellerProfiles.salesCount} + ${item.quantity}`, updatedAt: new Date() })
        .where(eq(sellerProfiles.id, product.sellerId));
    }

    const allDelivered = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
    const nextStatus = allDelivered.every((i) => i.status === "completed")
      ? "completed"
      : allDelivered.every((i) => i.status === "processing")
        ? "processing"
        : "awaiting_confirmation";

    await tx
      .update(orders)
      .set({
        status: nextStatus,
        paymentStatus: "succeeded",
        paidAt: new Date(),
        updatedAt: new Date(),
        completedAt: nextStatus === "completed" ? new Date() : null,
      })
      .where(eq(orders.id, orderId));

    await tx.insert(orderEvents).values({
      orderId,
      type: "payment_succeeded",
      message: "Тестовая оплата подтверждена, товар выдан",
      meta: { transactionId: meta.transactionId ?? null, nextStatus },
    });
  });

  const [updated] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  const paidItems = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));

  await db.insert(ledgerEntries).values([
    {
      orderId,
      userId: order.userId,
      type: "test_payment" as const,
      amountCents: -order.totalCents,
      description: `Тестовая оплата заказа ${order.orderNumber}`,
      meta: { transactionId: meta.transactionId ?? null },
    },
    {
      orderId,
      type: "platform_commission" as const,
      amountCents: order.commissionCents,
      description: `Комиссия платформы ${order.commissionRate}% по заказу ${order.orderNumber}`,
      meta: { rate: order.commissionRate },
    },
    {
      orderId,
      type: "seller_earnings" as const,
      amountCents: order.sellerEarningsCents,
      description: `Расчётная доля продавца по заказу ${order.orderNumber}`,
      meta: { commissionCents: order.commissionCents },
    },
  ]);

  await notify({
    userId: order.userId,
    type: "order",
    title: `Заказ ${order.orderNumber} оплачен`,
    body: paidItems.some((i) => i.deliveryContent || i.deliveryFileToken)
      ? "Цифровой товар выдан — откройте детали заказа."
      : "Заказ передан продавцу для выдачи.",
    link: `/orders/${orderId}`,
  });

  const sellerUserIds = await resolveSellerUserIds(paidItems.map((i) => i.sellerId).filter(Boolean) as number[]);
  for (const sellerUserId of sellerUserIds) {
    await notify({
      userId: sellerUserId,
      type: "order",
      title: `Новый оплаченный заказ ${order.orderNumber}`,
      body: "Проверьте раздел «Заказы» в кабинете продавца.",
      link: "/seller/orders",
    });
  }

  return { alreadyProcessed: false, order: updated };
}

export async function resolveSellerUserIds(sellerIds: number[]): Promise<number[]> {
  if (!sellerIds.length) return [];
  const rows = await db
    .select({ id: sellerProfiles.id, userId: sellerProfiles.userId })
    .from(sellerProfiles)
    .where(inArray(sellerProfiles.id, sellerIds));
  return rows.map((r) => r.userId);
}

export async function confirmOrderDelivery(userId: number, orderId: number) {
  const [order] = await db.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.userId, userId))).limit(1);
  if (!order) throw new ApiError(404, "order_not_found", "Заказ не найден");
  if (!["awaiting_confirmation", "paid_test", "processing"].includes(order.status)) {
    throw new ApiError(409, "invalid_status", "Заказ нельзя подтвердить в текущем статусе");
  }
  await db.update(orderItems).set({ status: "completed" }).where(eq(orderItems.orderId, orderId));
  await db
    .update(orders)
    .set({ status: "completed", completedAt: new Date(), updatedAt: new Date() })
    .where(eq(orders.id, orderId));
  await db.insert(orderEvents).values({
    orderId,
    type: "confirmed",
    actorId: userId,
    message: "Покупатель подтвердил получение товара",
    meta: {},
  });
  await notify({
    userId,
    type: "order",
    title: `Заказ ${order.orderNumber} завершён`,
    body: "Спасибо! Оставьте отзыв о покупке.",
    link: `/orders/${orderId}`,
  });
  const itemSellerIds = (await db.select().from(orderItems).where(eq(orderItems.orderId, orderId)))
    .map((i) => i.sellerId)
    .filter(Boolean) as number[];
  for (const sellerUserId of await resolveSellerUserIds(itemSellerIds)) {
    await notify({
      userId: sellerUserId,
      type: "order",
      title: `Заказ ${order.orderNumber} завершён`,
      body: "Покупатель подтвердил получение товара.",
      link: "/seller/orders",
    });
  }
}

export async function cancelOrder(userId: number, orderId: number) {
  const [order] = await db.select().from(orders).where(and(eq(orders.id, orderId), eq(orders.userId, userId))).limit(1);
  if (!order) throw new ApiError(404, "order_not_found", "Заказ не найден");
  if (order.status !== "awaiting_payment") {
    throw new ApiError(409, "invalid_status", "Отменить можно только неоплаченный заказ");
  }
  await db.transaction(async (tx) => {
    await tx.update(orders).set({ status: "cancelled", updatedAt: new Date() }).where(eq(orders.id, orderId));
    await tx.update(orderItems).set({ status: "cancelled" }).where(eq(orderItems.orderId, orderId));
    await tx.insert(orderEvents).values({
      orderId,
      type: "cancelled",
      actorId: userId,
      message: "Заказ отменён покупателем",
      meta: {},
    });
  });
}

/** Test-mode refund: restores stock, reverses seller earnings, keeps the audit trail. */
export async function refundOrder(orderId: number, actorId: number, reason: string) {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) throw new ApiError(404, "order_not_found", "Заказ не найден");
  if (["refunded", "awaiting_payment", "cancelled"].includes(order.status)) {
    throw new ApiError(409, "invalid_status", "Заказ нельзя вернуть в текущем статусе");
  }
  await db.transaction(async (tx) => {
    const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
    for (const item of items) {
      if (item.productId) {
        await tx
          .update(products)
          .set({ stock: sql`${products.stock} + ${item.quantity}` })
          .where(eq(products.id, item.productId));
      }
      if (item.variantId) {
        await tx
          .update(productVariants)
          .set({ stock: sql`${productVariants.stock} + ${item.quantity}` })
          .where(eq(productVariants.id, item.variantId));
      }
    }
    await tx
      .update(orders)
      .set({ status: "refunded", paymentStatus: "refunded", updatedAt: new Date() })
      .where(eq(orders.id, orderId));
    await tx.update(orderItems).set({ status: "refunded" }).where(eq(orderItems.orderId, orderId));
    await tx.insert(orderEvents).values({
      orderId,
      type: "refunded",
      actorId,
      message: `Тестовый возврат: ${reason}`,
      meta: { reason },
    });
    await tx.insert(ledgerEntries).values({
      orderId,
      type: "refund",
      amountCents: order.totalCents,
      description: `Тестовый возврат по заказу ${order.orderNumber}`,
      meta: { actorId, reason },
    });
  });
  await notify({
    userId: order.userId,
    type: "order",
    title: `Заказ ${order.orderNumber} возвращён`,
    body: reason,
    link: `/orders/${orderId}`,
  });
}

export async function toggleFavorite(userId: number, productId: number): Promise<boolean> {
  const [existing] = await db
    .select()
    .from(favorites)
    .where(and(eq(favorites.userId, userId), eq(favorites.productId, productId)))
    .limit(1);
  if (existing) {
    await db.delete(favorites).where(eq(favorites.id, existing.id));
    return false;
  }
  await db.insert(favorites).values({ userId, productId }).onConflictDoNothing();
  return true;
}
