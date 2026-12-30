import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orderItems, orders } from "@/db/schema";
import { handle } from "@/server/http";
import { verifyFileToken } from "@/server/files";
import { getSessionUserFromRequest } from "@/server/session";
import { ApiError, fail } from "@/server/http";

export const dynamic = "force-dynamic";

/**
 * Protected download endpoint: a signed short-lived token plus ownership check.
 * No permanent public links are ever created for private delivery files.
 */
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  return handle(async () => {
    const { token } = await ctx.params;
    const payload = verifyFileToken(token);
    if (!payload) return fail(403, "invalid_token", "Ссылка недействительна или истекла");

    const user = await getSessionUserFromRequest(req);
    if (!user) throw new ApiError(401, "unauthorized", "Требуется авторизация");

    const [item] = await db.select().from(orderItems).where(eq(orderItems.id, payload.oii)).limit(1);
    if (!item) return fail(404, "not_found", "Файл не найден");
    const [order] = await db.select().from(orders).where(eq(orders.id, item.orderId)).limit(1);
    const isStaff = user.roles.includes("admin") || user.roles.includes("moderator");
    if (!order || (order.userId !== user.id && !isStaff)) {
      return fail(403, "forbidden", "Нет доступа к файлу");
    }
    return Response.redirect(payload.url, 302);
  });
}
