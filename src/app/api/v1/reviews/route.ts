import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { orderItems, orders, products, reviewReports, reviews, sellerProfiles, users } from "@/db/schema";
import { ApiError, handle, ok, readJson, requireUser } from "@/server/http";
import { notify } from "@/server/notifications";
import { resolveSellerUserIds } from "@/server/orders";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handle(async () => {
    const productId = Number(new URL(req.url).searchParams.get("productId") ?? 0);
    const sellerId = Number(new URL(req.url).searchParams.get("sellerId") ?? 0);
    const conditions = [eq(reviews.isHidden, false)];
    if (productId) conditions.push(eq(reviews.productId, productId));
    if (sellerId) conditions.push(eq(reviews.sellerId, sellerId));
    const rows = await db
      .select({ review: reviews, user: users })
      .from(reviews)
      .innerJoin(users, eq(reviews.userId, users.id))
      .where(and(...conditions))
      .orderBy(desc(reviews.createdAt))
      .limit(50);
    return ok({
      items: rows.map((r) => ({
        id: r.review.id,
        rating: r.review.rating,
        text: r.review.text,
        sellerReply: r.review.sellerReply,
        productId: r.review.productId,
        createdAt: r.review.createdAt.toISOString(),
        authorName: r.user.firstName || r.user.username || "Покупатель",
      })),
    });
  });
}

/** One review per purchased order item, only after a completed purchase. */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const body = await readJson<{ orderItemId: number; rating: number; text?: string }>(req);
    const rating = Math.min(5, Math.max(1, Number(body.rating)));
    const [item] = await db.select().from(orderItems).where(eq(orderItems.id, Number(body.orderItemId))).limit(1);
    if (!item) throw new ApiError(404, "item_not_found", "Позиция заказа не найдена");
    const [order] = await db.select().from(orders).where(eq(orders.id, item.orderId)).limit(1);
    if (!order || order.userId !== user.id) throw new ApiError(403, "forbidden", "Отзыв можно оставить только на свою покупку");
    if (order.status !== "completed") throw new ApiError(409, "order_not_completed", "Отзыв доступен после завершения заказа");

    const [existing] = await db.select().from(reviews).where(eq(reviews.orderItemId, item.id)).limit(1);
    if (existing) throw new ApiError(409, "review_exists", "Отзыв уже оставлен");

    const [created] = await db
      .insert(reviews)
      .values({
        orderId: order.id,
        orderItemId: item.id,
        productId: item.productId,
        sellerId: item.sellerId,
        userId: user.id,
        rating,
        text: body.text?.slice(0, 2000),
      })
      .returning();

    if (item.productId) {
      const [agg] = await db
        .select({ avg: sql<string>`coalesce(avg(rating),0)`, count: sql<number>`count(*)::int` })
        .from(reviews)
        .where(and(eq(reviews.productId, item.productId), eq(reviews.isHidden, false)));
      await db
        .update(products)
        .set({ ratingAvg: Number(agg.avg).toFixed(2), ratingCount: Number(agg.count) })
        .where(eq(products.id, item.productId));
    }
    if (item.sellerId) {
      const [agg] = await db
        .select({ avg: sql<string>`coalesce(avg(rating),0)`, count: sql<number>`count(*)::int` })
        .from(reviews)
        .where(and(eq(reviews.sellerId, item.sellerId), eq(reviews.isHidden, false)));
      await db
        .update(sellerProfiles)
        .set({ ratingAvg: Number(agg.avg).toFixed(2), ratingCount: Number(agg.count), updatedAt: new Date() })
        .where(eq(sellerProfiles.id, item.sellerId));
      const sellerUserId = (await resolveSellerUserIds([item.sellerId]))[0];
      if (sellerUserId) {
        await notify({
          userId: sellerUserId,
          type: "review",
          title: "Новый отзыв о вашем товаре",
          body: `Оценка: ${rating}/5${body.text ? ` — «${body.text.slice(0, 120)}»` : ""}`,
          link: "/seller/reviews",
        });
      }
    }
    return ok({ review: { ...created, createdAt: created.createdAt.toISOString() } });
  });
}

/** Seller reply to a review, or a buyer report about a review. */
export async function PATCH(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const body = await readJson<{ reviewId: number; action: "reply" | "report"; message?: string; reason?: string }>(req);
    const [review] = await db.select().from(reviews).where(eq(reviews.id, Number(body.reviewId))).limit(1);
    if (!review) throw new ApiError(404, "review_not_found", "Отзыв не найден");

    if (body.action === "reply") {
      if (!user.seller || review.sellerId !== user.seller.id) {
        throw new ApiError(403, "forbidden", "Отвечать может только продавец товара");
      }
      await db
        .update(reviews)
        .set({ sellerReply: body.message?.slice(0, 2000), sellerRepliedAt: new Date() })
        .where(eq(reviews.id, review.id));
      await notify({ userId: review.userId, type: "review", title: "Продавец ответил на ваш отзыв", body: body.message?.slice(0, 200), link: "/profile" });
      return ok({ replied: true });
    }

    await db.insert(reviewReports).values({
      reviewId: review.id,
      reporterId: user.id,
      reason: body.reason?.slice(0, 500) ?? "Нарушение правил",
    });
    return ok({ reported: true });
  });
}
