import { and, count, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  advertisements,
  aiModerationJobs,
  aiModerationResults,
  auditLogs,
  collections,
  disputes,
  disputeMessages,
  homeBanners,
  ledgerEntries,
  moderationActions,
  orderItems,
  orders,
  productCategories,
  products,
  promoCodes,
  referralClicks,
  reviews,
  reviewReports,
  sellerProfiles,
  supportMessages,
  supportTickets,
  userRoles,
  users,
} from "@/db/schema";
import { ApiError, handle, ok, pagination, readJson, requireRole } from "@/server/http";
import { recordAudit, verifyAuditChain } from "@/server/audit";
import { getPlatformConfig, savePlatformConfig } from "@/server/settings";
import { refundOrder } from "@/server/orders";
import { runModeration } from "@/server/ai/service";
import { notify } from "@/server/notifications";
import { promoScope } from "@/server/pricing";

export const dynamic = "force-dynamic";

const STAFF = ["admin", "moderator"] as const;

export async function GET(req: Request) {
  return handle(async () => {
    await requireRole(req, ...STAFF);
    const url = new URL(req.url);
    const resource = url.searchParams.get("resource") ?? "stats";
    const { page, limit, offset } = pagination(url);
    const q = url.searchParams.get("q");

    switch (resource) {
      case "stats": {
        const [userCount] = await db.select({ v: count() }).from(users);
        const [sellerCount] = await db.select({ v: count() }).from(sellerProfiles);
        const [productCount] = await db.select({ v: count() }).from(products);
        const [orderCount] = await db.select({ v: count() }).from(orders);
        const [openDisputes] = await db.select({ v: count() }).from(disputes).where(sql`status in ('open','seller_reply','awaiting_user')`);
        const [openTickets] = await db.select({ v: count() }).from(supportTickets).where(sql`status in ('open','in_progress','waiting_user')`);
        const [openReports] = await db.select({ v: count() }).from(reviewReports).where(eq(reviewReports.status, "open"));
        const [pendingProducts] = await db.select({ v: count() }).from(products).where(eq(products.status, "pending"));
        const [revenue] = await db
          .select({ v: sql<number>`coalesce(sum(total_cents),0)::int`, commission: sql<number>`coalesce(sum(commission_cents),0)::int` })
          .from(orders)
          .where(sql`status in ('paid_test','processing','awaiting_confirmation','completed')`);
        const aiStats = await db
          .select({ status: aiModerationResults.status, v: count() })
          .from(aiModerationResults)
          .groupBy(aiModerationResults.status);
        const [aiFailed] = await db.select({ v: count() }).from(aiModerationJobs).where(eq(aiModerationJobs.status, "failed"));
        const [aiAvg] = await db
          .select({ v: sql<number>`coalesce(avg(duration_ms),0)::int` })
          .from(aiModerationJobs)
          .where(eq(aiModerationJobs.status, "done"));
        const [refClicks] = await db.select({ v: count() }).from(referralClicks);
        return ok({
          users: Number(userCount.v),
          sellers: Number(sellerCount.v),
          products: Number(productCount.v),
          orders: Number(orderCount.v),
          openDisputes: Number(openDisputes.v),
          openTickets: Number(openTickets.v),
          openReports: Number(openReports.v),
          pendingProducts: Number(pendingProducts.v),
          revenueCents: Number(revenue.v),
          commissionCents: Number(revenue.commission),
          referralClicks: Number(refClicks.v),
          ai: {
            total: aiStats.reduce((sum, s) => sum + Number(s.v), 0),
            approved: Number(aiStats.find((s) => s.status === "approved")?.v ?? 0),
            rejected: Number(aiStats.find((s) => s.status === "rejected")?.v ?? 0),
            needsReview: Number(aiStats.find((s) => s.status === "needs_review")?.v ?? 0),
            needsEdit: Number(aiStats.find((s) => s.status === "needs_edit")?.v ?? 0),
            failed: Number(aiFailed.v),
            avgDurationMs: Number(aiAvg.v),
          },
        });
      }
      case "users": {
        const term = q ? `%${q}%` : null;
        const rows = await db
          .select({ user: users, roles: userRoles })
          .from(users)
          .leftJoin(userRoles, eq(userRoles.userId, users.id))
          .where(term ? or(ilike(users.username, term), ilike(users.email, term), ilike(users.firstName, term)) : undefined)
          .orderBy(desc(users.createdAt))
          .limit(limit)
          .offset(offset);
        const grouped = new Map<number, { user: typeof users.$inferSelect; roles: string[] }>();
        for (const row of rows) {
          const entry = grouped.get(row.user.id) ?? { user: row.user, roles: [] };
          if (row.roles) entry.roles.push(row.roles.role);
          grouped.set(row.user.id, entry);
        }
        return ok({
          items: [...grouped.values()].map(({ user, roles }) => ({
            id: user.id,
            username: user.username,
            firstName: user.firstName,
            email: user.email,
            photoUrl: user.photoUrl,
            status: user.status,
            statusReason: user.statusReason,
            languageCode: user.languageCode,
            referralCode: user.referralCode,
            testBalancePoints: user.testBalancePoints,
            createdAt: user.createdAt.toISOString(),
            roles,
          })),
        });
      }
      case "sellers": {
        const rows = await db
          .select({ seller: sellerProfiles, user: users })
          .from(sellerProfiles)
          .leftJoin(users, eq(sellerProfiles.userId, users.id))
          .orderBy(desc(sellerProfiles.createdAt))
          .limit(limit)
          .offset(offset);
        return ok({
          items: rows.map((r) => ({
            ...r.seller,
            createdAt: r.seller.createdAt.toISOString(),
            username: r.user?.username ?? null,
            telegramId: r.user?.telegramId ?? null,
          })),
        });
      }
      case "products": {
        const rows = await db
          .select({ product: products, seller: sellerProfiles })
          .from(products)
          .leftJoin(sellerProfiles, eq(products.sellerId, sellerProfiles.id))
          .where(q ? ilike(products.title, `%${q}%`) : undefined)
          .orderBy(desc(products.createdAt))
          .limit(limit)
          .offset(offset);
        return ok({
          items: rows.map((r) => ({
            ...r.product,
            createdAt: r.product.createdAt.toISOString(),
            sellerName: r.seller?.displayName ?? null,
            sellerStatus: r.seller?.status ?? null,
          })),
        });
      }
      case "orders": {
        const rows = await db
          .select({ order: orders, user: users })
          .from(orders)
          .leftJoin(users, eq(orders.userId, users.id))
          .orderBy(desc(orders.createdAt))
          .limit(limit)
          .offset(offset);
        return ok({
          items: rows.map((r) => ({
            ...r.order,
            createdAt: r.order.createdAt.toISOString(),
            buyerName: r.user?.firstName || r.user?.username || "Покупатель",
          })),
        });
      }
      case "disputes": {
        const rows = await db
          .select({ dispute: disputes, order: orders })
          .from(disputes)
          .leftJoin(orders, eq(disputes.orderId, orders.id))
          .orderBy(desc(disputes.createdAt))
          .limit(limit)
          .offset(offset);
        const messages = await db.select().from(disputeMessages);
        return ok({
          items: rows.map((r) => ({
            ...r.dispute,
            createdAt: r.dispute.createdAt.toISOString(),
            orderNumber: r.order?.orderNumber ?? null,
            totalCents: r.order?.totalCents ?? 0,
            messages: messages
              .filter((m) => m.disputeId === r.dispute.id)
              .map((m) => ({ ...m, createdAt: m.createdAt.toISOString() })),
          })),
        });
      }
      case "reviews": {
        const rows = await db
          .select({ review: reviews, user: users, product: products })
          .from(reviews)
          .leftJoin(users, eq(reviews.userId, users.id))
          .leftJoin(products, eq(reviews.productId, products.id))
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
      case "reports": {
        const rows = await db
          .select({ report: reviewReports, review: reviews })
          .from(reviewReports)
          .leftJoin(reviews, eq(reviewReports.reviewId, reviews.id))
          .orderBy(desc(reviewReports.createdAt))
          .limit(limit)
          .offset(offset);
        return ok({ items: rows.map((r) => ({ ...r.report, createdAt: r.report.createdAt.toISOString(), review: r.review })) });
      }
      case "moderation": {
        const rows = await db
          .select({ action: moderationActions, product: products })
          .from(moderationActions)
          .leftJoin(products, eq(moderationActions.productId, products.id))
          .orderBy(desc(moderationActions.createdAt))
          .limit(limit)
          .offset(offset);
        return ok({ items: rows.map((r) => ({ ...r.action, createdAt: r.action.createdAt.toISOString(), productTitle: r.product?.title ?? null })) });
      }
      case "support": {
        const rows = await db
          .select({ ticket: supportTickets, user: users })
          .from(supportTickets)
          .leftJoin(users, eq(supportTickets.userId, users.id))
          .orderBy(desc(supportTickets.updatedAt))
          .limit(limit)
          .offset(offset);
        const messages = await db.select().from(supportMessages);
        return ok({
          items: rows.map((r) => ({
            ...r.ticket,
            createdAt: r.ticket.createdAt.toISOString(),
            updatedAt: r.ticket.updatedAt.toISOString(),
            userName: r.user?.firstName || r.user?.username || "Пользователь",
            messages: messages
              .filter((m) => m.ticketId === r.ticket.id)
              .map((m) => ({ ...m, createdAt: m.createdAt.toISOString() })),
          })),
        });
      }
      case "promo": {
        const rows = await db.select().from(promoCodes).orderBy(desc(promoCodes.id)).limit(limit).offset(offset);
        return ok({ items: rows.map((r) => ({ ...r, scope: promoScope(r) })) });
      }
      case "ads": {
        const rows = await db.select().from(advertisements).orderBy(desc(advertisements.id)).limit(limit).offset(offset);
        const banners = await db.select().from(homeBanners).orderBy(desc(homeBanners.sortOrder));
        const sets = await db.select().from(collections).orderBy(desc(collections.sortOrder));
        return ok({ items: rows, banners, collections: sets });
      }
      case "settings": {
        const config = await getPlatformConfig();
        const [commission] = await db.select().from(ledgerEntries).orderBy(desc(ledgerEntries.id)).limit(1);
        void commission;
        return ok({ config, promotionNote: "Списание средств за рекламу отключено до подключения платёжного провайдера." });
      }
      case "ledger": {
        const rows = await db.select().from(ledgerEntries).orderBy(desc(ledgerEntries.id)).limit(limit).offset(offset);
        return ok({ items: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })) });
      }
      case "audit": {
        const rows = await db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(limit).offset(offset);
        const integrity = await verifyAuditChain(200);
        return ok({
          items: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
          integrity,
        });
      }
      case "ai": {
        const rows = await db
          .select({ result: aiModerationResults, job: aiModerationJobs, product: products, seller: sellerProfiles })
          .from(aiModerationResults)
          .innerJoin(aiModerationJobs, eq(aiModerationResults.jobId, aiModerationJobs.id))
          .innerJoin(products, eq(aiModerationResults.productId, products.id))
          .leftJoin(sellerProfiles, eq(products.sellerId, sellerProfiles.id))
          .orderBy(desc(aiModerationResults.id))
          .limit(limit)
          .offset(offset);
        return ok({
          items: rows.map((r) => ({
            ...r.result,
            createdAt: r.result.createdAt.toISOString(),
            productTitle: r.product.title,
            productStatus: r.product.status,
            productDescription: r.product.description,
            productImages: r.product.id,
            sellerName: r.seller?.displayName ?? null,
            trigger: r.job.trigger,
            status2: r.job.status,
            durationMs: r.job.durationMs,
            costUsd: r.job.costUsd,
            error: r.job.error,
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
    const user = await requireRole(req, "admin");
    const resource = new URL(req.url).searchParams.get("resource") ?? "";
    const body = await readJson<Record<string, unknown>>(req);

    if (resource === "promo") {
      const [created] = await db
        .insert(promoCodes)
        .values({
          ownerId: null,
          code: String(body.code ?? "").toUpperCase(),
          discountType: body.discountType === "fixed" ? "fixed" : "percent",
          value: Math.max(1, Number(body.value ?? 1)),
          maxUses: Math.max(0, Number(body.maxUses ?? 0)),
          perUserLimit: Math.max(1, Number(body.perUserLimit ?? 1)),
          minOrderCents: Math.max(0, Number(body.minOrderCents ?? 0)),
          productId: body.productId ? Number(body.productId) : null,
          expiresAt: body.expiresAt ? new Date(String(body.expiresAt)) : null,
        })
        .returning();
      await recordAudit({ actorId: user.id, action: "promo.create", objectType: "promo_code", objectId: created.id, after: { code: created.code } });
      return ok({ promo: created });
    }

    if (resource === "ads") {
      const [created] = await db
        .insert(advertisements)
        .values({
          title: String(body.title ?? "Рекламная кампания"),
          imageUrl: body.imageUrl ? String(body.imageUrl) : null,
          linkUrl: body.linkUrl ? String(body.linkUrl) : null,
          placement: (body.placement as "home_hero") ?? "home_hero",
          weight: Math.max(1, Number(body.weight ?? 1)),
          priceCents: body.priceCents ? Number(body.priceCents) : null,
        })
        .returning();
      await recordAudit({ actorId: user.id, action: "ads.create", objectType: "advertisement", objectId: created.id });
      return ok({ ad: created });
    }

    if (resource === "banners") {
      const [created] = await db
        .insert(homeBanners)
        .values({
          title: String(body.title ?? "Баннер"),
          subtitle: body.subtitle ? String(body.subtitle) : null,
          imageUrl: body.imageUrl ? String(body.imageUrl) : null,
          linkUrl: body.linkUrl ? String(body.linkUrl) : null,
          sortOrder: Number(body.sortOrder ?? 0),
        })
        .returning();
      await recordAudit({ actorId: user.id, action: "banner.create", objectType: "home_banner", objectId: created.id });
      return ok({ banner: created });
    }

    if (resource === "collections") {
      const [created] = await db
        .insert(collections)
        .values({
          slug: String(body.slug ?? `set-${Date.now()}`),
          title: String(body.title ?? "Подборка"),
          subtitle: body.subtitle ? String(body.subtitle) : null,
          productIds: Array.isArray(body.productIds) ? (body.productIds as number[]).map(Number) : [],
          sortOrder: Number(body.sortOrder ?? 0),
        })
        .returning();
      await recordAudit({ actorId: user.id, action: "collection.create", objectType: "collection", objectId: created.id });
      return ok({ collection: created });
    }

    if (resource === "categories") {
      const [created] = await db
        .insert(productCategories)
        .values({
          slug: String(body.slug ?? `cat-${Date.now()}`),
          nameRu: String(body.nameRu ?? "Категория"),
          nameEn: String(body.nameEn ?? "Category"),
          icon: body.icon ? String(body.icon) : null,
          parentId: body.parentId ? Number(body.parentId) : null,
          sortOrder: Number(body.sortOrder ?? 0),
        })
        .returning();
      await recordAudit({ actorId: user.id, action: "category.create", objectType: "product_category", objectId: created.id });
      return ok({ category: created });
    }

    throw new ApiError(400, "unknown_resource", "Неизвестный раздел");
  });
}

export async function PATCH(req: Request) {
  return handle(async () => {
    const user = await requireRole(req, ...STAFF);
    const resource = new URL(req.url).searchParams.get("resource") ?? "";
    const body = await readJson<Record<string, unknown>>(req);
    const isModerator = user.roles.includes("moderator");

    const staffOnly = () => {
      if (isModerator && !user.roles.includes("admin")) {
        throw new ApiError(403, "forbidden", "Действие доступно только администратору");
      }
    };

    switch (resource) {
      case "users": {
        staffOnly();
        const userId = Number(body.userId);
        const action = String(body.action ?? "");
        const [target] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
        if (!target) throw new ApiError(404, "user_not_found", "Пользователь не найден");
        if (action === "block" || action === "limit" || action === "unblock") {
          const status = action === "block" ? "blocked" : action === "limit" ? "limited" : "active";
          await db
            .update(users)
            .set({ status, statusReason: String(body.reason ?? ""), updatedAt: new Date() })
            .where(eq(users.id, userId));
          await recordAudit({
            actorId: user.id,
            action: `user.${action}`,
            objectType: "user",
            objectId: userId,
            before: { status: target.status },
            after: { status, reason: body.reason },
          });
          await notify({ userId, type: "system", title: `Статус аккаунта изменён: ${status}`, body: String(body.reason ?? "") });
          return ok({ status });
        }
        if (action === "set_roles") {
          const roles = (Array.isArray(body.roles) ? (body.roles as string[]) : ["buyer"]) as ("buyer" | "seller" | "moderator" | "admin")[];
          await db.delete(userRoles).where(eq(userRoles.userId, userId));
          await db.insert(userRoles).values(roles.map((role) => ({ userId, role })));
          await recordAudit({
            actorId: user.id,
            action: "user.set_roles",
            objectType: "user",
            objectId: userId,
            before: { roles: [] },
            after: { roles },
          });
          return ok({ roles });
        }
        throw new ApiError(400, "unknown_action", "Неизвестное действие");
      }
      case "sellers": {
        staffOnly();
        const sellerId = Number(body.sellerId);
        const action = String(body.action ?? "");
        const [seller] = await db.select().from(sellerProfiles).where(eq(sellerProfiles.id, sellerId)).limit(1);
        if (!seller) throw new ApiError(404, "seller_not_found", "Продавец не найден");
        if (action === "approve" || action === "reject" || action === "block" || action === "limit") {
          const status = action === "approve" ? "approved" : action === "reject" ? "rejected" : action === "block" ? "blocked" : "pending";
          await db
            .update(sellerProfiles)
            .set({ status, statusReason: String(body.reason ?? ""), updatedAt: new Date() })
            .where(eq(sellerProfiles.id, sellerId));
          await recordAudit({
            actorId: user.id,
            action: `seller.${action}`,
            objectType: "seller_profile",
            objectId: sellerId,
            before: { status: seller.status },
            after: { status, reason: body.reason },
          });
          await notify({
            userId: seller.userId,
            type: "system",
            title: `Магазин ${seller.displayName}: ${status}`,
            body: String(body.reason ?? ""),
            link: "/seller",
          });
          return ok({ status });
        }
        if (action === "commission") {
          const value = Number(body.commissionPercent);
          if (!Number.isFinite(value) || value < 0 || value > 90) throw new ApiError(400, "invalid_commission", "Некорректная ставка комиссии");
          await db
            .update(sellerProfiles)
            .set({ commissionOverride: value.toFixed(2), updatedAt: new Date() })
            .where(eq(sellerProfiles.id, sellerId));
          await recordAudit({
            actorId: user.id,
            action: "seller.commission",
            objectType: "seller_profile",
            objectId: sellerId,
            before: { commissionOverride: seller.commissionOverride },
            after: { commissionOverride: value },
          });
          return ok({ commissionPercent: value });
        }
        throw new ApiError(400, "unknown_action", "Неизвестное действие");
      }
      case "products": {
        const productId = Number(body.productId);
        const action = String(body.action ?? "");
        const [product] = await db.select().from(products).where(eq(products.id, productId)).limit(1);
        if (!product) throw new ApiError(404, "product_not_found", "Товар не найден");
        const statusMap: Record<string, "approved" | "rejected" | "hidden" | "archived"> = {
          approve: "approved",
          reject: "rejected",
          hide: "hidden",
          delete: "archived",
        };
        if (action in statusMap) {
          await db
            .update(products)
            .set({
              status: statusMap[action],
              moderationNote: String(body.reason ?? product.moderationNote ?? ""),
              publishedAt: action === "approve" ? new Date() : product.publishedAt,
              updatedAt: new Date(),
            })
            .where(eq(products.id, productId));
          await db.insert(moderationActions).values({ productId, moderatorId: user.id, action, reason: String(body.reason ?? "") });
          await recordAudit({
            actorId: user.id,
            action: `product.${action}`,
            objectType: "product",
            objectId: productId,
            before: { status: product.status },
            after: { status: statusMap[action], reason: body.reason },
          });
          const [seller] = await db.select().from(sellerProfiles).where(eq(sellerProfiles.id, product.sellerId)).limit(1);
          if (seller) {
            await notify({
              userId: seller.userId,
              type: "product",
              title: `Товар «${product.title}» — ${statusMap[action]}`,
              body: String(body.reason ?? ""),
              link: `/seller/products/${productId}`,
            });
          }
          return ok({ status: statusMap[action] });
        }
        if (action === "category") {
          await db.update(products).set({ categoryId: Number(body.categoryId), updatedAt: new Date() }).where(eq(products.id, productId));
          await recordAudit({
            actorId: user.id,
            action: "product.category",
            objectType: "product",
            objectId: productId,
            before: { categoryId: product.categoryId },
            after: { categoryId: body.categoryId },
          });
          return ok({ categoryId: body.categoryId });
        }
        throw new ApiError(400, "unknown_action", "Неизвестное действие");
      }
      case "orders": {
        staffOnly();
        const orderId = Number(body.orderId);
        const action = String(body.action ?? "");
        if (action === "refund") {
          await refundOrder(orderId, user.id, String(body.reason ?? "Решение администратора"));
          await recordAudit({ actorId: user.id, action: "order.refund", objectType: "order", objectId: orderId, context: { reason: body.reason } });
          return ok({ refunded: true });
        }
        if (action === "complete") {
          await db.update(orderItems).set({ status: "completed" }).where(eq(orderItems.orderId, orderId));
          await db.update(orders).set({ status: "completed", completedAt: new Date() }).where(eq(orders.id, orderId));
          await recordAudit({ actorId: user.id, action: "order.complete", objectType: "order", objectId: orderId });
          return ok({ completed: true });
        }
        if (action === "cancel") {
          await db.update(orders).set({ status: "cancelled", updatedAt: new Date() }).where(eq(orders.id, orderId));
          await db.update(orderItems).set({ status: "cancelled" }).where(eq(orderItems.orderId, orderId));
          await recordAudit({ actorId: user.id, action: "order.cancel", objectType: "order", objectId: orderId });
          return ok({ cancelled: true });
        }
        throw new ApiError(400, "unknown_action", "Неизвестное действие");
      }
      case "disputes": {
        staffOnly();
        const disputeId = Number(body.disputeId);
        const action = String(body.action ?? "");
        const [dispute] = await db.select().from(disputes).where(eq(disputes.id, disputeId)).limit(1);
        if (!dispute) throw new ApiError(404, "dispute_not_found", "Спор не найден");
        const note = String(body.note ?? "");
        const resolutionMap: Record<string, "buyer_favor" | "seller_favor" | "more_info" | "redelivery" | "order_cancelled" | "refund_test"> = {
          resolve_buyer: "buyer_favor",
          resolve_seller: "seller_favor",
          more_info: "more_info",
          redelivery: "redelivery",
          cancel_order: "order_cancelled",
          refund: "refund_test",
        };
        if (action in resolutionMap) {
          await db
            .update(disputes)
            .set({
              status: action === "more_info" ? "awaiting_user" : "resolved",
              resolution: resolutionMap[action],
              resolutionNote: note,
              resolvedById: user.id,
              resolvedAt: action === "more_info" ? null : new Date(),
            })
            .where(eq(disputes.id, disputeId));
          if (action !== "more_info") {
            const [order] = await db.select().from(orders).where(eq(orders.id, dispute.orderId)).limit(1);
            if (action === "resolve_buyer" || action === "refund" || action === "cancel_order") {
              await refundOrder(dispute.orderId, user.id, note || "Решение спора в пользу покупателя");
            } else {
              await db.update(orderItems).set({ status: "completed" }).where(eq(orderItems.orderId, dispute.orderId));
              if (order) {
                await db.update(orders).set({ status: "completed", completedAt: new Date() }).where(eq(orders.id, order.id));
                await notify({ userId: order.userId, type: "dispute", title: `Спор по заказу ${order.orderNumber} решён в пользу продавца`, body: note, link: `/orders/${order.id}` });
              }
            }
          }
          await db.insert(disputeMessages).values({
            disputeId,
            authorId: user.id,
            authorRole: "staff",
            message: note || "Решение по спору принято",
          });
          await recordAudit({
            actorId: user.id,
            action: `dispute.${action}`,
            objectType: "dispute",
            objectId: disputeId,
            before: { status: dispute.status, resolution: dispute.resolution },
            after: { resolution: resolutionMap[action], note },
          });
          return ok({ resolution: resolutionMap[action] });
        }
        throw new ApiError(400, "unknown_action", "Неизвестное действие");
      }
      case "reviews": {
        const reviewId = Number(body.reviewId);
        const action = String(body.action ?? "");
        const [review] = await db.select().from(reviews).where(eq(reviews.id, reviewId)).limit(1);
        if (!review) throw new ApiError(404, "review_not_found", "Отзыв не найден");
        if (action === "hide" || action === "unhide") {
          await db
            .update(reviews)
            .set({ isHidden: action === "hide", hiddenReason: String(body.reason ?? "") })
            .where(eq(reviews.id, reviewId));
          await recordAudit({
            actorId: user.id,
            action: `review.${action}`,
            objectType: "review",
            objectId: reviewId,
            before: { isHidden: review.isHidden },
            after: { isHidden: action === "hide" },
          });
          return ok({ isHidden: action === "hide" });
        }
        throw new ApiError(400, "unknown_action", "Неизвестное действие");
      }
      case "reports": {
        staffOnly();
        const reportId = Number(body.reportId);
        const status = String(body.action ?? "") === "dismiss" ? "dismissed" : "resolved";
        await db.update(reviewReports).set({ status }).where(eq(reviewReports.id, reportId));
        await recordAudit({ actorId: user.id, action: `report.${status}`, objectType: "review_report", objectId: reportId });
        return ok({ status });
      }
      case "support": {
        const ticketId = Number(body.ticketId);
        const status = String(body.status ?? "");
        const [ticket] = await db.select().from(supportTickets).where(eq(supportTickets.id, ticketId)).limit(1);
        if (!ticket) throw new ApiError(404, "ticket_not_found", "Обращение не найдено");
        await db
          .update(supportTickets)
          .set({ status: (status || ticket.status) as "open", assigneeId: user.id, updatedAt: new Date() })
          .where(eq(supportTickets.id, ticketId));
        if (body.message) {
          await db.insert(supportMessages).values({
            ticketId,
            authorId: user.id,
            isStaff: true,
            message: String(body.message).slice(0, 4000),
          });
          await notify({ userId: ticket.userId, type: "support", title: `Ответ поддержки: ${ticket.subject}`, body: String(body.message).slice(0, 200), link: `/support?ticket=${ticketId}` });
        }
        await recordAudit({
          actorId: user.id,
          action: "support.update",
          objectType: "support_ticket",
          objectId: ticketId,
          before: { status: ticket.status },
          after: { status },
        });
        return ok({ updated: true });
      }
      case "promo": {
        staffOnly();
        const promoId = Number(body.promoId);
        const [promo] = await db.select().from(promoCodes).where(eq(promoCodes.id, promoId)).limit(1);
        if (!promo) throw new ApiError(404, "promo_not_found", "Промокод не найден");
        await db
          .update(promoCodes)
          .set({
            isActive: typeof body.isActive === "boolean" ? body.isActive : promo.isActive,
            value: body.value != null ? Number(body.value) : promo.value,
            maxUses: body.maxUses != null ? Number(body.maxUses) : promo.maxUses,
          })
          .where(eq(promoCodes.id, promoId));
        await recordAudit({
          actorId: user.id,
          action: "promo.update",
          objectType: "promo_code",
          objectId: promoId,
          before: { isActive: promo.isActive, value: promo.value },
          after: { isActive: body.isActive, value: body.value },
        });
        return ok({ updated: true });
      }
      case "ads": {
        staffOnly();
        const adId = Number(body.adId);
        const [ad] = await db.select().from(advertisements).where(eq(advertisements.id, adId)).limit(1);
        if (!ad) throw new ApiError(404, "ad_not_found", "Реклама не найдена");
        await db
          .update(advertisements)
          .set({ status: body.status === "active" ? "active" : "inactive", weight: body.weight != null ? Number(body.weight) : ad.weight })
          .where(eq(advertisements.id, adId));
        await recordAudit({
          actorId: user.id,
          action: "ads.update",
          objectType: "advertisement",
          objectId: adId,
          before: { status: ad.status, weight: ad.weight },
          after: { status: body.status, weight: body.weight },
        });
        return ok({ updated: true });
      }
      case "settings": {
        staffOnly();
        const config = await savePlatformConfig(body as Record<string, never>);
        await recordAudit({
          actorId: user.id,
          action: "platform.settings",
          objectType: "platform_settings",
          objectId: "platform",
          after: config as unknown as Record<string, unknown>,
        });
        return ok({ config });
      }
      case "ai": {
        const jobId = Number(body.jobId);
        const action = String(body.action ?? "");
        const [result] = await db.select().from(aiModerationResults).where(eq(aiModerationResults.jobId, jobId)).limit(1);
        if (!result) throw new ApiError(404, "job_not_found", "Проверка не найдена");
        if (action === "approve" || action === "reject") {
          const status = action === "approve" ? "approved" : "rejected";
          await db
            .update(products)
            .set({ status, moderationNote: String(body.comment ?? `Решение модератора: ${status}`), publishedAt: action === "approve" ? new Date() : null })
            .where(eq(products.id, result.productId));
          await db.insert(moderationActions).values({
            productId: result.productId,
            moderatorId: user.id,
            action: `ai_override_${action}`,
            reason: String(body.comment ?? ""),
          });
          await recordAudit({
            actorId: user.id,
            action: `ai_moderation.manual_${action}`,
            objectType: "product",
            objectId: result.productId,
            before: { status: result.status },
            after: { status },
            context: { jobId, comment: body.comment },
          });
          return ok({ status });
        }
        if (action === "retry") {
          const run = await runModeration(result.productId, "admin_retry", user.id);
          return ok({ status: run.verdict.status, explanation: run.verdict.explanation, violations: run.verdict.violations });
        }
        if (action === "comment") {
          await db.insert(moderationActions).values({
            productId: result.productId,
            moderatorId: user.id,
            action: "comment",
            reason: String(body.comment ?? "").slice(0, 500),
          });
          return ok({ commented: true });
        }
        throw new ApiError(400, "unknown_action", "Неизвестное действие");
      }
      case "categories": {
        staffOnly();
        const categoryId = Number(body.categoryId);
        const [category] = await db.select().from(productCategories).where(eq(productCategories.id, categoryId)).limit(1);
        if (!category) throw new ApiError(404, "category_not_found", "Категория не найдена");
        await db
          .update(productCategories)
          .set({
            nameRu: body.nameRu ? String(body.nameRu) : category.nameRu,
            nameEn: body.nameEn ? String(body.nameEn) : category.nameEn,
            isActive: typeof body.isActive === "boolean" ? body.isActive : category.isActive,
            sortOrder: body.sortOrder != null ? Number(body.sortOrder) : category.sortOrder,
          })
          .where(eq(productCategories.id, categoryId));
        await recordAudit({
          actorId: user.id,
          action: "category.update",
          objectType: "product_category",
          objectId: categoryId,
          before: { nameRu: category.nameRu, isActive: category.isActive },
          after: { nameRu: body.nameRu, isActive: body.isActive },
        });
        return ok({ updated: true });
      }
      case "banners": {
        staffOnly();
        const bannerId = Number(body.bannerId);
        await db
          .update(homeBanners)
          .set({ isActive: Boolean(body.isActive), sortOrder: body.sortOrder != null ? Number(body.sortOrder) : undefined })
          .where(eq(homeBanners.id, bannerId));
        await recordAudit({ actorId: user.id, action: "banner.update", objectType: "home_banner", objectId: bannerId, after: body });
        return ok({ updated: true });
      }
      case "collections": {
        staffOnly();
        const setId = Number(body.collectionId);
        await db
          .update(collections)
          .set({
            isActive: Boolean(body.isActive),
            productIds: Array.isArray(body.productIds) ? (body.productIds as number[]).map(Number) : undefined,
          })
          .where(eq(collections.id, setId));
        await recordAudit({ actorId: user.id, action: "collection.update", objectType: "collection", objectId: setId, after: body });
        return ok({ updated: true });
      }
      default:
        throw new ApiError(400, "unknown_resource", "Неизвестный раздел");
    }
  });
}

export async function DELETE(req: Request) {
  return handle(async () => {
    const user = await requireRole(req, "admin");
    const resource = new URL(req.url).searchParams.get("resource") ?? "";
    const id = Number(new URL(req.url).searchParams.get("id"));
    if (!id) throw new ApiError(400, "id_required", "Не указан идентификатор");
    if (resource === "promo") {
      await db.delete(promoCodes).where(eq(promoCodes.id, id));
    } else if (resource === "ads") {
      await db.delete(advertisements).where(eq(advertisements.id, id));
    } else if (resource === "banners") {
      await db.delete(homeBanners).where(eq(homeBanners.id, id));
    } else if (resource === "collections") {
      await db.delete(collections).where(eq(collections.id, id));
    } else if (resource === "categories") {
      await db.delete(productCategories).where(and(eq(productCategories.id, id), isNull(productCategories.id)));
    } else {
      throw new ApiError(400, "unknown_resource", "Неизвестный раздел");
    }
    await recordAudit({ actorId: user.id, action: `${resource}.delete`, objectType: resource, objectId: id });
    return ok({ deleted: true });
  });
}
