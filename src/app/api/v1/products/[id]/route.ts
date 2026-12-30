import { eq } from "drizzle-orm";
import { db } from "@/db";
import { moderationActions, products } from "@/db/schema";
import { ApiError, handle, ok, readJson, requireUser } from "@/server/http";
import { getProductDetail } from "@/server/products";
import { runModeration } from "@/server/ai/service";
import { toggleFavorite } from "@/server/orders";
import { recordAudit } from "@/server/audit";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, ctx: Params) {
  return handle(async () => {
    const { id } = await ctx.params;
    const { getSessionUserFromRequest } = await import("@/server/session");
    const viewer = await getSessionUserFromRequest(req);
    const detail = await getProductDetail(Number(id), viewer?.id);
    return ok(detail);
  });
}

/** Product-level actions: favorite, report (complaint), publish (AI moderation). */
export async function POST(req: Request, ctx: Params) {
  return handle(async () => {
    const { id } = await ctx.params;
    const user = await requireUser(req);
    const productId = Number(id);
    const body = await readJson<{ action: "publish" | "favorite" | "report"; reason?: string }>(req);

    if (body.action === "favorite") {
      return ok({ favorite: await toggleFavorite(user.id, productId) });
    }

    const [product] = await db.select().from(products).where(eq(products.id, productId)).limit(1);
    if (!product) throw new ApiError(404, "product_not_found", "Товар не найден");

    if (body.action === "report") {
      await db.insert(moderationActions).values({
        productId,
        moderatorId: user.id,
        action: "complaint",
        reason: body.reason?.slice(0, 500) ?? "Без описания",
      });
      return ok({ reported: true });
    }

    if (product.sellerId !== user.seller?.id && !user.roles.includes("admin")) {
      throw new ApiError(403, "forbidden", "Недостаточно прав для публикации товара");
    }
    await db
      .update(products)
      .set({ status: "pending", updatedAt: new Date(), moderationNote: "Ожидает проверки LumoGo AI" })
      .where(eq(products.id, productId));
    const run = await runModeration(productId, "publish", user.id);
    return ok({
      status: run.verdict.status,
      productStatus: run.result?.status ?? run.verdict.status,
      explanation: run.verdict.explanation,
      violations: run.verdict.violations,
      recommendations: run.verdict.recommendations,
      improvedDescription: run.verdict.improved_description,
      model: run.verdict.model,
    });
  });
}

/** Re-run moderation (seller appeal or staff retry). */
export async function PATCH(req: Request, ctx: Params) {
  return handle(async () => {
    const { id } = await ctx.params;
    const user = await requireUser(req);
    const productId = Number(id);
    const body = await readJson<{ action: "retry_ai" }>(req);
    if (body.action !== "retry_ai") throw new ApiError(400, "unknown_action", "Неизвестное действие");
    const [product] = await db.select().from(products).where(eq(products.id, productId)).limit(1);
    if (!product) throw new ApiError(404, "product_not_found", "Товар не найден");
    const isOwner = product.sellerId === user.seller?.id;
    const isStaff = user.roles.includes("admin") || user.roles.includes("moderator");
    if (!isOwner && !isStaff) throw new ApiError(403, "forbidden", "Недостаточно прав");
    await recordAudit({
      actorId: user.id,
      action: "ai_moderation.retry",
      objectType: "product",
      objectId: productId,
      context: { by: isStaff ? "staff" : "seller" },
    });
    const run = await runModeration(productId, isStaff ? "admin_retry" : "manual", user.id);
    return ok({
      status: run.verdict.status,
      violations: run.verdict.violations,
      recommendations: run.verdict.recommendations,
      explanation: run.verdict.explanation,
      improvedDescription: run.verdict.improved_description,
    });
  });
}
