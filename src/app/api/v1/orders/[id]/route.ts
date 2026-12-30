import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { disputeMessages, disputes, orderEvents, orderItems, orders, reviews, sellerProfiles } from "@/db/schema";
import { ApiError, handle, ok, readJson, requireUser } from "@/server/http";
import { cancelOrder, confirmOrderDelivery, refundOrder } from "@/server/orders";
import { paymentHistoryForOrder } from "@/server/payments";
import { notify } from "@/server/notifications";
import { recordAudit } from "@/server/audit";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

async function loadOrder(orderId: number, userId: number, isStaff: boolean) {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) throw new ApiError(404, "order_not_found", "Заказ не найден");
  if (!isStaff && order.userId !== userId) throw new ApiError(403, "forbidden", "Нет доступа к чужому заказу");
  return order;
}

export async function GET(req: Request, ctx: Params) {
  return handle(async () => {
    const { id } = await ctx.params;
    const user = await requireUser(req);
    const isStaff = user.roles.includes("admin") || user.roles.includes("moderator");
    const order = await loadOrder(Number(id), user.id, isStaff);
    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    const events = await db.select().from(orderEvents).where(eq(orderEvents.orderId, order.id)).orderBy(asc(orderEvents.id));
    const payments = await paymentHistoryForOrder(order.id);
    const [dispute] = await db.select().from(disputes).where(eq(disputes.orderId, order.id)).orderBy(asc(disputes.id)).limit(1);
    const messages = dispute
      ? await db.select().from(disputeMessages).where(eq(disputeMessages.disputeId, dispute.id)).orderBy(asc(disputeMessages.id))
      : [];
    const orderReviews = await db.select().from(reviews).where(eq(reviews.orderId, order.id));
    return ok({
      order: { ...order, createdAt: order.createdAt.toISOString(), paidAt: order.paidAt, completedAt: order.completedAt },
      items: items.map((i) => ({
        ...i,
        createdAt: i.createdAt.toISOString(),
        deliveredAt: i.deliveredAt,
        hasReview: orderReviews.some((r) => r.orderItemId === i.id),
      })),
      events: events.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
      payments: payments.map((p) => ({ ...p, createdAt: p.createdAt.toISOString(), events: p.events.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })) })),
      dispute: dispute ? { ...dispute, createdAt: dispute.createdAt.toISOString() } : null,
      disputeMessages: messages.map((m) => ({ ...m, createdAt: m.createdAt.toISOString() })),
    });
  });
}

/** Buyer actions on their own order: confirm delivery, cancel, open dispute, dispute message. */
export async function POST(req: Request, ctx: Params) {
  return handle(async () => {
    const { id } = await ctx.params;
    const user = await requireUser(req);
    const orderId = Number(id);
    const isStaff = user.roles.includes("admin") || user.roles.includes("moderator");
    const order = await loadOrder(orderId, user.id, isStaff);
    const body = await readJson<{
      action: "confirm" | "cancel" | "dispute" | "dispute_message";
      reason?: string;
      description?: string;
      evidenceUrl?: string;
      message?: string;
    }>(req);

    if (body.action === "confirm") {
      await confirmOrderDelivery(user.id, orderId);
      const [fresh] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
      return ok({ confirmed: true, status: fresh?.status });
    }
    if (body.action === "cancel") {
      await cancelOrder(user.id, orderId);
      return ok({ cancelled: true });
    }

    if (body.action === "dispute") {
      const [existing] = await db.select().from(disputes).where(eq(disputes.orderId, orderId)).limit(1);
      if (existing && ["open", "seller_reply", "awaiting_user"].includes(existing.status)) {
        throw new ApiError(409, "dispute_open", "Спор по заказу уже открыт");
      }
      const reason = (body.reason ?? "other") as "not_received" | "not_as_described" | "delivery_error" | "file_problem" | "other";
      const [dispute] = await db
        .insert(disputes)
        .values({
          orderId,
          openedById: user.id,
          reason,
          description: body.description?.slice(0, 2000) ?? "Без описания",
          evidenceUrl: body.evidenceUrl,
        })
        .returning();
      await db.update(orders).set({ status: "disputed", updatedAt: new Date() }).where(eq(orders.id, orderId));
      await db.insert(disputeMessages).values({
        disputeId: dispute.id,
        authorId: user.id,
        authorRole: "buyer",
        message: body.description?.slice(0, 2000) ?? "Без описания",
        attachmentUrl: body.evidenceUrl,
      });
      await db.insert(orderEvents).values({ orderId, type: "dispute_opened", actorId: user.id, message: "Покупатель открыл спор" });
      const sellerIds = (await db.select().from(orderItems).where(eq(orderItems.orderId, orderId))).map((i) => i.sellerId).filter(Boolean) as number[];
      for (const sellerId of sellerIds) {
        const [seller] = await db.select().from(sellerProfiles).where(eq(sellerProfiles.id, sellerId)).limit(1);
        if (seller) {
          await notify({
            userId: seller.userId,
            type: "dispute",
            title: `Открыт спор по заказу ${order.orderNumber}`,
            body: "Ответьте покупателю в разделе заказов.",
            link: `/seller/orders`,
          });
        }
      }
      await notify({ userId: order.userId, type: "dispute", title: `Спор по заказу ${order.orderNumber} открыт`, link: `/orders/${orderId}` });
      return ok({ disputeId: dispute.id });
    }

    if (body.action === "dispute_message") {
      const [dispute] = await db.select().from(disputes).where(eq(disputes.orderId, orderId)).limit(1);
      if (!dispute) throw new ApiError(404, "dispute_not_found", "Спор не найден");
      const staff = isStaff;
      await db.insert(disputeMessages).values({
        disputeId: dispute.id,
        authorId: user.id,
        authorRole: staff ? "staff" : order.userId === user.id ? "buyer" : "seller",
        message: (body.message ?? "").slice(0, 2000),
      });
      if (staff && dispute.status === "open") {
        await db.update(disputes).set({ status: "awaiting_user" }).where(eq(disputes.id, dispute.id));
      }
      return ok({ posted: true });
    }

    throw new ApiError(400, "unknown_action", "Неизвестное действие");
  });
}

async function res(orderId: number) {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  return { status: order?.status };
}

/** Admin refund/cancel endpoint (kept here for order-scoped actions). */
export async function PATCH(req: Request, ctx: Params) {
  return handle(async () => {
    const { id } = await ctx.params;
    const user = await requireUser(req);
    if (!user.roles.includes("admin")) throw new ApiError(403, "forbidden", "Требуются права администратора");
    const orderId = Number(id);
    const body = await readJson<{ action: "refund" | "complete"; reason?: string }>(req);
    const order = await loadOrder(orderId, user.id, true);
    if (body.action === "refund") {
      await refundOrder(orderId, user.id, body.reason ?? "Решение администратора");
    } else {
      await db.update(orderItems).set({ status: "completed" }).where(eq(orderItems.orderId, orderId));
      await db.update(orders).set({ status: "completed", completedAt: new Date() }).where(eq(orders.id, orderId));
      await notify({ userId: order.userId, type: "order", title: `Заказ ${order.orderNumber} завершён`, link: `/orders/${orderId}` });
    }
    await recordAudit({
      actorId: user.id,
      action: `order.${body.action}`,
      objectType: "order",
      objectId: orderId,
      after: { status: body.action === "refund" ? "refunded" : "completed" },
      context: { reason: body.reason },
    });
    return ok({ done: true });
  });
}
