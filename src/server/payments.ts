import { eq } from "drizzle-orm";
import { db } from "@/db";
import { orderItems, orders, paymentEvents, paymentTransactions } from "@/db/schema";
import { ApiError } from "@/server/http";
import { markOrderPaid } from "@/server/orders";
import { recordAudit } from "@/server/audit";

/**
 * Payment abstraction. Only the TEST provider is enabled for stage 1; real
 * providers must implement the same interface and go through legal onboarding.
 */
export interface PaymentProvider {
  id: string;
  testMode: boolean;
  createPayment(input: {
    orderId: number;
    userId: number;
    amountCents: number;
    currency: string;
    idempotencyKey: string;
  }): Promise<{ transactionId: number; status: string; redirectUrl: string }>;
  getStatus(transactionId: number): Promise<string>;
}

export class TestPaymentProvider implements PaymentProvider {
  id = "test";
  testMode = true;

  async createPayment(input: {
    orderId: number;
    userId: number;
    amountCents: number;
    currency: string;
    idempotencyKey: string;
  }) {
    const [existing] = await db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existing) {
      return {
        transactionId: existing.id,
        status: existing.status,
        redirectUrl: `/orders/${input.orderId}?test_payment=${existing.id}`,
      };
    }
    const [tx] = await db
      .insert(paymentTransactions)
      .values({
        orderId: input.orderId,
        userId: input.userId,
        provider: this.id,
        amountCents: input.amountCents,
        currency: input.currency,
        status: "pending",
        testMode: true,
        idempotencyKey: input.idempotencyKey,
        externalId: `test_${input.idempotencyKey}`,
      })
      .returning();
    await db.insert(paymentEvents).values({
      transactionId: tx.id,
      type: "created",
      payload: { provider: this.id, testMode: true },
    });
    return { transactionId: tx.id, status: "pending", redirectUrl: `/orders/${input.orderId}?test_payment=${tx.id}` };
  }

  async getStatus(transactionId: number) {
    const [tx] = await db.select().from(paymentTransactions).where(eq(paymentTransactions.id, transactionId)).limit(1);
    return tx?.status ?? "unknown";
  }
}

export const paymentProviderRegistry: Record<string, PaymentProvider> = {
  test: new TestPaymentProvider(),
};

export function resolveProvider(name?: string): PaymentProvider {
  return paymentProviderRegistry[name ?? "test"] ?? paymentProviderRegistry.test;
}

export async function createTestPayment(userId: number, orderId: number, idempotencyKey?: string) {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (!order) throw new ApiError(404, "order_not_found", "Заказ не найден");
  if (order.userId !== userId) throw new ApiError(403, "forbidden", "Доступ к чужому заказу запрещён");
  if (order.status !== "awaiting_payment") {
    throw new ApiError(409, "invalid_status", "Заказ уже оплачен или отменён");
  }
  const provider = resolveProvider("test");
  const key = idempotencyKey ?? `order_${orderId}_${order.totalCents}`;
  const result = await provider.createPayment({
    orderId,
    userId,
    amountCents: order.totalCents,
    currency: order.totalCents ? "RUB" : "RUB",
    idempotencyKey: key,
  });
  return { ...result, amountCents: order.totalCents, testMode: true };
}

/** Confirms a TEST payment (idempotent) and triggers digital delivery. */
export async function confirmTestPayment(
  userId: number,
  transactionId: number,
  opts: { isAdmin?: boolean } = {},
) {
  const [tx] = await db.select().from(paymentTransactions).where(eq(paymentTransactions.id, transactionId)).limit(1);
  if (!tx) throw new ApiError(404, "transaction_not_found", "Платёжная транзакция не найдена");
  if (!opts.isAdmin && tx.userId !== userId) throw new ApiError(403, "forbidden", "Чужая транзакция недоступна");
  if (tx.status === "succeeded") {
    return { transactionId: tx.id, status: "succeeded", alreadyProcessed: true };
  }
  if (["cancelled", "failed", "refunded"].includes(tx.status)) {
    throw new ApiError(409, "invalid_status", "Транзакция закрыта и не может быть подтверждена");
  }

  await db.transaction(async (trx) => {
    await trx
      .update(paymentTransactions)
      .set({ status: "succeeded", updatedAt: new Date() })
      .where(eq(paymentTransactions.id, tx.id));
    await trx.insert(paymentEvents).values({
      transactionId: tx.id,
      type: "succeeded",
      payload: { testMode: true, actorId: userId },
    });
  });

  await markOrderPaid(tx.orderId, { transactionId: tx.id });
  await recordAudit({
    actorId: userId,
    action: "payment.test_confirm",
    objectType: "payment_transaction",
    objectId: tx.id,
    after: { orderId: tx.orderId, amountCents: tx.amountCents },
    context: { testMode: true },
  });

  return { transactionId: tx.id, status: "succeeded", alreadyProcessed: false };
}

export async function cancelTestPayment(userId: number, transactionId: number, opts: { isAdmin?: boolean } = {}) {
  const [tx] = await db.select().from(paymentTransactions).where(eq(paymentTransactions.id, transactionId)).limit(1);
  if (!tx) throw new ApiError(404, "transaction_not_found", "Платёжная транзакция не найдена");
  if (!opts.isAdmin && tx.userId !== userId) throw new ApiError(403, "forbidden", "Чужая транзакция недоступна");
  if (tx.status === "succeeded") throw new ApiError(409, "invalid_status", "Оплаченную транзакцию нельзя отменить");
  await db.transaction(async (trx) => {
    await trx
      .update(paymentTransactions)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(eq(paymentTransactions.id, tx.id));
    await trx.insert(paymentEvents).values({
      transactionId: tx.id,
      type: "cancelled",
      payload: { actorId: userId },
    });
    await trx.update(orders).set({ status: "awaiting_payment", paymentStatus: "created" }).where(eq(orders.id, tx.orderId));
  });
  return { transactionId: tx.id, status: "cancelled" };
}

export async function paymentHistoryForOrder(orderId: number) {
  const txs = await db.select().from(paymentTransactions).where(eq(paymentTransactions.orderId, orderId));
  const events = txs.length
    ? await db.select().from(paymentEvents).orderBy(paymentEvents.id)
    : [];
  return txs.map((tx) => ({
    ...tx,
    events: events.filter((e) => e.transactionId === tx.id),
  }));
}

export async function unpaidItemHint(orderId: number) {
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  return items.length;
}
