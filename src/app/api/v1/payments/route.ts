import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { paymentTransactions } from "@/db/schema";
import { ApiError, handle, ok, readJson, requireUser } from "@/server/http";
import { cancelTestPayment, confirmTestPayment, createTestPayment, paymentHistoryForOrder } from "@/server/payments";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const orderId = new URL(req.url).searchParams.get("orderId");
    if (orderId) return ok(await paymentHistoryForOrder(Number(orderId)));
    const rows = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.userId, user.id))
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(50);
    return ok({ items: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })) });
  });
}

/**
 * Test-only payment flow. `action=create|confirm|cancel`.
 * Real money transfers are intentionally not implemented at this stage.
 */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const body = await readJson<{ action: "create" | "confirm" | "cancel"; orderId?: number; transactionId?: number; idempotencyKey?: string }>(req);
    if (body.action === "create") {
      if (!body.orderId) throw new ApiError(400, "order_required", "Не указан заказ");
      return ok(await createTestPayment(user.id, Number(body.orderId), body.idempotencyKey));
    }
    if (body.action === "confirm") {
      if (!body.transactionId) throw new ApiError(400, "transaction_required", "Не указана транзакция");
      return ok(await confirmTestPayment(user.id, Number(body.transactionId)));
    }
    if (body.action === "cancel") {
      if (!body.transactionId) throw new ApiError(400, "transaction_required", "Не указана транзакция");
      return ok(await cancelTestPayment(user.id, Number(body.transactionId)));
    }
    throw new ApiError(400, "unknown_action", "Неизвестное действие");
  });
}
