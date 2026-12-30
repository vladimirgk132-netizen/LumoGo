import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  aiModerationJobs,
  aiModerationResults,
  orderEvents,
  orderItems,
  orders,
  productCategories,
  productImages,
  productVariants,
  products,
  promoCodes,
  reviews,
  sellerProfiles,
  users,
} from "@/db/schema";
import { ApiError, handle, ok, pagination, readJson, requireUser } from "@/server/http";
import { sellerAnalytics } from "@/server/products";
import { notify } from "@/server/notifications";
import { recordAudit } from "@/server/audit";
import { commissionRateForSeller, getPlatformConfig } from "@/server/settings";
import { computeCommission } from "@/server/pricing";
import { signFileToken } from "@/server/files";

export const dynamic = "force-dynamic";

async function sellerIdFor(userId: number): Promise<number> {
  const [seller] = await db.select().from(sellerProfiles).where(eq(sellerProfiles.userId, userId)).limit(1);
  if (!seller) throw new ApiError(403, "seller_required", "Профиль продавца не найден");
  if (seller.status !== "approved") throw new ApiError(403, "seller_not_approved", "Магазин не прошёл проверку");
  return seller.id;
}

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const resource = new URL(req.url).searchParams.get("resource") ?? "overview";
    const { page, limit, offset } = pagination(new URL(req.url));
    const sellerId = await sellerIdFor(user.id);

    switch (resource) {
      case "overview": {
        const analytics = await sellerAnalytics(sellerId);
        const [seller] = await db.select().from(sellerProfiles).where(eq(sellerProfiles.id, sellerId)).limit(1);
        const platform = await getPlatformConfig();
        const commissionRate = await commissionRateForSeller(seller?.commissionOverride ?? null);
        return ok({
          seller,
          analytics,
          commissionRate,
          platformCommissionRate: platform.commissionPercent,
          payoutNote: "Выплаты не подключены: работает тестовая модель учёта.",
        });
      }
      case "products": {
        const rows = await db
          .select({ product: products, category: productCategories })
          .from(products)
          .leftJoin(productCategories, eq(products.categoryId, productCategories.id))
          .where(and(eq(products.sellerId, sellerId), isNull(products.deletedAt)))
          .orderBy(desc(products.updatedAt))
          .limit(limit)
          .offset(offset);
        const items = [];
        for (const row of rows) {
          const images = await db
            .select()
            .from(productImages)
            .where(eq(productImages.productId, row.product.id))
            .orderBy(asc(productImages.sortOrder));
          const variants = await db.select().from(productVariants).where(eq(productVariants.productId, row.product.id));
          const [ai] = await db
            .select({ result: aiModerationResults, job: aiModerationJobs })
            .from(aiModerationResults)
            .leftJoin(aiModerationJobs, eq(aiModerationResults.jobId, aiModerationJobs.id))
            .where(eq(aiModerationResults.productId, row.product.id))
            .orderBy(desc(aiModerationResults.id))
            .limit(1);
          const pool = await db
            .select({ total: sql<number>`count(*)::int`, used: sql<number>`count(*) filter (where is_used)::int` })
            .from(sql`product_delivery_items`)
            .where(sql`product_id = ${row.product.id}`);
          items.push({
            ...row.product,
            createdAt: row.product.createdAt.toISOString(),
            updatedAt: row.product.updatedAt.toISOString(),
            publishedAt: row.product.publishedAt,
            categoryNameRu: row.category?.nameRu ?? null,
            images: images.map((i) => i.url),
            variants,
            ai: ai
              ? {
                  status: ai.result.status,
                  explanation: ai.result.explanation,
                  violations: ai.result.violations,
                  recommendations: ai.result.recommendations,
                  improvedDescription: ai.result.improvedDescription,
                  model: ai.result.model,
                  confidence: ai.result.confidence,
                  updatedAt: ai.result.createdAt.toISOString(),
                }
              : null,
            deliveryPool: { total: Number(pool[0]?.total ?? 0), used: Number(pool[0]?.used ?? 0) },
          });
        }
        return ok({ items });
      }
      case "orders": {
        const rows = await db
          .select({ item: orderItems, order: orders, buyer: users })
          .from(orderItems)
          .innerJoin(orders, eq(orderItems.orderId, orders.id))
          .leftJoin(users, eq(orders.userId, users.id))
          .where(eq(orderItems.sellerId, sellerId))
          .orderBy(desc(orders.createdAt))
          .limit(limit)
          .offset(offset);
        return ok({
          items: rows.map((r) => ({
            ...r.item,
            createdAt: r.item.createdAt.toISOString(),
            orderNumber: r.order.orderNumber,
            orderStatus: r.order.status,
            buyerName: r.buyer?.firstName || r.buyer?.username || "Покупатель",
            buyerUsername: r.buyer?.username ?? null,
            placedAt: r.order.createdAt.toISOString(),
          })),
        });
      }
      case "reviews": {
        const rows = await db
          .select({ review: reviews, user: users, product: products })
          .from(reviews)
          .leftJoin(users, eq(reviews.userId, users.id))
          .leftJoin(products, eq(reviews.productId, products.id))
          .where(eq(reviews.sellerId, sellerId))
          .orderBy(desc(reviews.createdAt))
          .limit(limit)
          .offset(offset);
        return ok({
          items: rows.map((r) => ({
            ...r.review,
            createdAt: r.review.createdAt.toISOString(),
            authorName: r.user?.firstName || r.user?.username || "Покупатель",
            productTitle: r.product?.title ?? null,
          })),
        });
      }
      case "promo": {
        const rows = await db.select().from(promoCodes).where(eq(promoCodes.ownerId, sellerId)).orderBy(desc(promoCodes.id));
        return ok({ items: rows });
      }
      case "settings": {
        const [seller] = await db.select().from(sellerProfiles).where(eq(sellerProfiles.id, sellerId)).limit(1);
        return ok({ seller });
      }
      case "ai": {
        const rows = await db
          .select({ result: aiModerationResults, job: aiModerationJobs, product: products })
          .from(aiModerationResults)
          .innerJoin(aiModerationJobs, eq(aiModerationResults.jobId, aiModerationJobs.id))
          .innerJoin(products, eq(aiModerationResults.productId, products.id))
          .where(eq(products.sellerId, sellerId))
          .orderBy(desc(aiModerationResults.id))
          .limit(limit)
          .offset(offset);
        return ok({
          items: rows.map((r) => ({
            ...r.result,
            createdAt: r.result.createdAt.toISOString(),
            productTitle: r.product.title,
            productStatus: r.product.status,
            trigger: r.job.trigger,
            durationMs: r.job.durationMs,
          })),
        });
      }
      default:
        throw new ApiError(404, "not_found", "Раздел не найден");
    }
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const resource = new URL(req.url).searchParams.get("resource") ?? "";
    const sellerId = await sellerIdFor(user.id);
    const body = await readJson<Record<string, unknown>>(req);

    if (resource === "promo") {
      const code = String(body.code ?? "").trim().toUpperCase();
      if (!code) throw new ApiError(400, "code_required", "Укажите промокод");
      const [created] = await db
        .insert(promoCodes)
        .values({
          ownerId: sellerId,
          code,
          discountType: body.discountType === "fixed" ? "fixed" : "percent",
          value: Math.max(1, Number(body.value ?? 1)),
          maxUses: Math.max(0, Number(body.maxUses ?? 0)),
          perUserLimit: Math.max(1, Number(body.perUserLimit ?? 1)),
          minOrderCents: Math.max(0, Number(body.minOrderCents ?? 0)),
          productId: body.productId ? Number(body.productId) : null,
          expiresAt: body.expiresAt ? new Date(String(body.expiresAt)) : null,
        })
        .returning();
      return ok({ promo: created });
    }

    if (resource === "orders") {
      if (body.action !== "deliver") throw new ApiError(400, "unknown_action", "Неизвестное действие");
      const itemId = Number(body.orderItemId);
      const [item] = await db
        .select()
        .from(orderItems)
        .where(and(eq(orderItems.id, itemId), eq(orderItems.sellerId, sellerId)))
        .limit(1);
      if (!item) throw new ApiError(404, "item_not_found", "Позиция заказа не найдена");
      const content = String(body.content ?? "").slice(0, 4000);
      const fileUrl = body.fileUrl ? String(body.fileUrl) : null;
      await db
        .update(orderItems)
        .set({
          deliveryContent: content || item.deliveryContent,
          deliveryFileUrl: fileUrl ?? item.deliveryFileUrl,
          deliveryFileToken: fileUrl ? signFileToken({ url: fileUrl, orderItemId: item.id }) : item.deliveryFileToken,
          status: "awaiting_confirmation",
          deliveredAt: new Date(),
        })
        .where(eq(orderItems.id, item.id));

      const siblings = await db.select().from(orderItems).where(eq(orderItems.orderId, item.orderId));
      const nextStatus = siblings.every((i) => i.status === "awaiting_confirmation" || i.status === "completed")
        ? "awaiting_confirmation"
        : "processing";
      await db.update(orders).set({ status: nextStatus, updatedAt: new Date() }).where(eq(orders.id, item.orderId));
      await db.insert(orderEvents).values({
        orderId: item.orderId,
        type: "delivered",
        actorId: user.id,
        message: "Продавец передал товар покупателю",
        meta: { orderItemId: item.id },
      });
      const [buyerOrder] = await db.select({ userId: orders.userId }).from(orders).where(eq(orders.id, item.orderId)).limit(1);
      await notify({
        userId: buyerOrder?.userId ?? user.id,
        type: "delivery",
        title: "Товар выдан",
        body: "Проверьте состав заказа и подтвердите получение.",
        link: `/orders/${item.orderId}`,
      });
      return ok({ delivered: true });
    }

    if (resource === "reviews") {
      const reviewId = Number(body.reviewId);
      const [review] = await db.select().from(reviews).where(eq(reviews.id, reviewId)).limit(1);
      if (!review || review.sellerId !== sellerId) throw new ApiError(404, "review_not_found", "Отзыв не найден");
      await db
        .update(reviews)
        .set({ sellerReply: String(body.message ?? "").slice(0, 2000), sellerRepliedAt: new Date() })
        .where(eq(reviews.id, reviewId));
      await notify({ userId: review.userId, type: "review", title: "Продавец ответил на ваш отзыв", link: "/profile" });
      return ok({ replied: true });
    }

    if (resource === "settings") {
      const [updated] = await db
        .update(sellerProfiles)
        .set({
          displayName: body.displayName ? String(body.displayName).trim() : undefined,
          about: body.about ? String(body.about).slice(0, 2000) : undefined,
          logoUrl: body.logoUrl ? String(body.logoUrl) : undefined,
          bannerUrl: body.bannerUrl ? String(body.bannerUrl) : undefined,
          updatedAt: new Date(),
        })
        .where(eq(sellerProfiles.id, sellerId))
        .returning();
      return ok({ seller: updated });
    }

    throw new ApiError(404, "not_found", "Раздел не найден");
  });
}

export async function PATCH(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const resource = new URL(req.url).searchParams.get("resource") ?? "";
    if (resource !== "orders") throw new ApiError(400, "unknown_action", "Неизвестное действие");
    const body = await readJson<{ orderId: number }>(req);
    const sellerId = await sellerIdFor(user.id);
    const [order] = await db.select().from(orders).where(eq(orders.id, Number(body.orderId))).limit(1);
    if (!order) throw new ApiError(404, "order_not_found", "Заказ не найден");
    const items = await db
      .select()
      .from(orderItems)
      .where(and(eq(orderItems.orderId, order.id), eq(orderItems.sellerId, sellerId)));
    if (!items.length) throw new ApiError(403, "forbidden", "Заказ не содержит ваших товаров");
    await db.update(orderItems).set({ status: "completed" }).where(inArray(orderItems.id, items.map((i) => i.id)));
    const others = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    if (others.every((i) => i.status === "completed")) {
      await db.update(orders).set({ status: "completed", completedAt: new Date() }).where(eq(orders.id, order.id));
      await notify({ userId: order.userId, type: "order", title: `Заказ ${order.orderNumber} завершён`, link: `/orders/${order.id}` });
    }
    const commission = computeCommission(order.totalCents, Number(order.commissionRate));
    await recordAudit({
      actorId: user.id,
      action: "seller.order_complete",
      objectType: "order",
      objectId: order.id,
      after: { commissionCents: commission.commissionCents, sellerCents: commission.sellerCents },
    });
    return ok({ completed: true });
  });
}

export async function DELETE(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const resource = new URL(req.url).searchParams.get("resource") ?? "";
    const sellerId = await sellerIdFor(user.id);
    const id = Number(new URL(req.url).searchParams.get("id"));
    if (resource === "promo" && id) {
      await db.delete(promoCodes).where(and(eq(promoCodes.id, id), eq(promoCodes.ownerId, sellerId)));
      return ok({ deleted: true });
    }
    throw new ApiError(400, "unknown_action", "Неизвестное действие");
  });
}
