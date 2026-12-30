import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { orderItems, orders } from "@/db/schema";
import { ApiError, handle, ok, pagination, readJson, requireUser } from "@/server/http";
import { checkout } from "@/server/orders";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const url = new URL(req.url);
    const { page, limit, offset } = pagination(url);
    const scope = url.searchParams.get("scope") ?? "mine";
    const conditions = scope === "all" && (user.roles.includes("admin") || user.roles.includes("moderator"))
      ? []
      : [eq(orders.userId, user.id)];

    const rows = await db
      .select()
      .from(orders)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(orders.createdAt))
      .limit(limit)
      .offset(offset);

    const items = await db
      .select({ item: orderItems })
      .from(orderItems)
      .where(inArray(orderItems.orderId, rows.length ? rows.map((r) => r.id) : [-1]));

    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(orders)
      .where(conditions.length ? and(...conditions) : undefined);

    return ok({
      items: rows.map((order) => ({
        ...order,
        createdAt: order.createdAt.toISOString(),
        items: items.filter((i) => i.item.orderId === order.id).map((i) => ({ ...i.item, createdAt: i.item.createdAt.toISOString() })),
      })),
      total: Number(total),
      page,
      limit,
      pages: Math.max(1, Math.ceil(Number(total) / limit)),
    });
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const body = await readJson<{ promoCode?: string; idempotencyKey?: string; deliveryInfo?: string }>(req);
    const result = await checkout({
      userId: user.id,
      promoCode: body.promoCode,
      idempotencyKey: body.idempotencyKey,
      deliveryInfo: body.deliveryInfo,
    });
    return ok(result);
  });
}
