/**
 * LumoGo database schema (Drizzle ORM / PostgreSQL).
 *
 * Money is always stored in minor units (cents / kopecks) as integers to avoid
 * floating point drift. Timestamps use `timestamp with time zone`.
 */
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/* ------------------------------------------------------------------ enums */

export const userStatusEnum = pgEnum("user_status", ["active", "blocked", "limited"]);
export const roleEnum = pgEnum("user_role", ["buyer", "seller", "moderator", "admin"]);
export const sellerStatusEnum = pgEnum("seller_status", ["pending", "approved", "rejected", "blocked"]);
export const productStatusEnum = pgEnum("product_status", [
  "draft",
  "pending",
  "needs_edit",
  "approved",
  "rejected",
  "hidden",
  "archived",
]);
export const deliveryTypeEnum = pgEnum("delivery_type", ["auto", "manual", "file", "code", "service"]);
export const deliveryKindEnum = pgEnum("delivery_kind", ["code", "file", "text"]);
export const orderStatusEnum = pgEnum("order_status", [
  "awaiting_payment",
  "paid_test",
  "processing",
  "awaiting_confirmation",
  "completed",
  "disputed",
  "cancelled",
  "refunded",
]);
export const orderItemStatusEnum = pgEnum("order_item_status", [
  "awaiting_payment",
  "processing",
  "awaiting_confirmation",
  "completed",
  "disputed",
  "cancelled",
  "refunded",
]);
export const paymentStatusEnum = pgEnum("payment_status", [
  "created",
  "pending",
  "succeeded",
  "failed",
  "cancelled",
  "refunded",
]);
export const ledgerTypeEnum = pgEnum("ledger_type", [
  "test_payment",
  "platform_commission",
  "seller_earnings",
  "refund",
  "adjustment",
]);
export const disputeStatusEnum = pgEnum("dispute_status", [
  "open",
  "seller_reply",
  "awaiting_user",
  "resolved",
  "cancelled",
]);
export const disputeResolutionEnum = pgEnum("dispute_resolution", [
  "buyer_favor",
  "seller_favor",
  "more_info",
  "redelivery",
  "order_cancelled",
  "refund_test",
]);
export const disputeReasonEnum = pgEnum("dispute_reason", [
  "not_received",
  "not_as_described",
  "delivery_error",
  "file_problem",
  "other",
]);
export const ticketStatusEnum = pgEnum("ticket_status", ["open", "in_progress", "waiting_user", "resolved", "closed"]);
export const reportStatusEnum = pgEnum("report_status", ["open", "resolved", "dismissed"]);
export const promoTypeEnum = pgEnum("promo_type", ["percent", "fixed"]);
export const adPlacementEnum = pgEnum("ad_placement", ["home_hero", "home_strip", "catalog_top", "product_sidebar"]);
export const adStatusEnum = pgEnum("ad_status", ["active", "inactive"]);
export const notificationTypeEnum = pgEnum("notification_type", [
  "order",
  "delivery",
  "dispute",
  "review",
  "product",
  "support",
  "system",
]);
export const aiJobStatusEnum = pgEnum("ai_job_status", ["pending", "running", "done", "failed"]);
export const aiResultStatusEnum = pgEnum("ai_result_status", [
  "approved",
  "needs_review",
  "rejected",
  "needs_edit",
]);

/* ------------------------------------------------------------------ users */

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    telegramId: text("telegram_id"),
    username: text("username"),
    firstName: text("first_name"),
    lastName: text("last_name"),
    photoUrl: text("photo_url"),
    email: text("email"),
    passwordHash: text("password_hash"),
    emailVerified: boolean("email_verified").notNull().default(false),
    languageCode: text("language_code").notNull().default("ru"),
    status: userStatusEnum("status").notNull().default("active"),
    statusReason: text("status_reason"),
    referralCode: text("referral_code").notNull(),
    referredById: integer("referred_by_id"),
    testBalancePoints: integer("test_balance_points").notNull().default(0),
    notificationSettings: jsonb("notification_settings")
      .$type<Record<string, boolean>>()
      .notNull()
      .default({ telegram: true, internal: true, email: false }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("users_telegram_id_uq").on(t.telegramId),
    uniqueIndex("users_email_uq").on(t.email),
    uniqueIndex("users_referral_code_uq").on(t.referralCode),
  ],
);

export const userRoles = pgTable(
  "user_roles",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    role: roleEnum("role").notNull().default("buyer"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("user_roles_uq").on(t.userId, t.role)],
);

export const sellerProfiles = pgTable(
  "seller_profiles",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    slug: text("slug").notNull(),
    about: text("about"),
    logoUrl: text("logo_url"),
    bannerUrl: text("banner_url"),
    status: sellerStatusEnum("status").notNull().default("pending"),
    statusReason: text("status_reason"),
    commissionOverride: numeric("commission_override", { precision: 5, scale: 2 }),
    ratingAvg: numeric("rating_avg", { precision: 3, scale: 2 }).notNull().default("0"),
    ratingCount: integer("rating_count").notNull().default(0),
    salesCount: integer("sales_count").notNull().default(0),
    payoutTestPoints: integer("payout_test_points").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("seller_user_uq").on(t.userId), uniqueIndex("seller_slug_uq").on(t.slug)],
);

/* ------------------------------------------------------- catalogue / goods */

export const productCategories = pgTable(
  "product_categories",
  {
    id: serial("id").primaryKey(),
    parentId: integer("parent_id"),
    slug: text("slug").notNull(),
    nameRu: text("name_ru").notNull(),
    nameEn: text("name_en").notNull(),
    icon: text("icon"),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("category_slug_uq").on(t.slug), index("category_parent_idx").on(t.parentId)],
);

export const products = pgTable(
  "products",
  {
    id: serial("id").primaryKey(),
    sellerId: integer("seller_id").notNull().references(() => sellerProfiles.id, { onDelete: "cascade" }),
    categoryId: integer("category_id").references(() => productCategories.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    shortDescription: text("short_description"),
    description: text("description").notNull().default(""),
    attributes: jsonb("attributes").$type<Record<string, string>>().notNull().default({}),
    deliveryType: deliveryTypeEnum("delivery_type").notNull().default("code"),
    priceCents: integer("price_cents").notNull().default(0),
    oldPriceCents: integer("old_price_cents"),
    currency: text("currency").notNull().default("RUB"),
    stock: integer("stock").notNull().default(0),
    status: productStatusEnum("status").notNull().default("draft"),
    moderationNote: text("moderation_note"),
    salesCount: integer("sales_count").notNull().default(0),
    viewsCount: integer("views_count").notNull().default(0),
    ratingAvg: numeric("rating_avg", { precision: 3, scale: 2 }).notNull().default("0"),
    ratingCount: integer("rating_count").notNull().default(0),
    isPromoted: boolean("is_promoted").notNull().default(false),
    promotionWeight: integer("promotion_weight").notNull().default(0),
    saleTerms: text("sale_terms"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("product_status_idx").on(t.status),
    index("product_seller_idx").on(t.sellerId),
    index("product_category_idx").on(t.categoryId),
    index("product_created_idx").on(t.createdAt),
  ],
);

export const productImages = pgTable(
  "product_images",
  {
    id: serial("id").primaryKey(),
    productId: integer("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    alt: text("alt"),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("product_images_product_idx").on(t.productId)],
);

export const productVariants = pgTable(
  "product_variants",
  {
    id: serial("id").primaryKey(),
    productId: integer("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    attributes: jsonb("attributes").$type<Record<string, string>>().notNull().default({}),
    priceCents: integer("price_cents").notNull(),
    oldPriceCents: integer("old_price_cents"),
    stock: integer("stock").notNull().default(0),
    sku: text("sku"),
    isActive: boolean("is_active").notNull().default(true),
  },
  (t) => [index("variants_product_idx").on(t.productId)],
);

/** Pool of deliverable content (keys, file links, texts) used for auto delivery. */
export const productDeliveryItems = pgTable(
  "product_delivery_items",
  {
    id: serial("id").primaryKey(),
    productId: integer("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    variantId: integer("variant_id").references(() => productVariants.id, { onDelete: "set null" }),
    kind: deliveryKindEnum("kind").notNull().default("code"),
    content: text("content").notNull(),
    isUsed: boolean("is_used").notNull().default(false),
    orderId: integer("order_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("delivery_item_product_idx").on(t.productId, t.isUsed)],
);

/* ------------------------------------------------------------ cart / favs */

export const carts = pgTable(
  "carts",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("cart_user_uq").on(t.userId)],
);

export const cartItems = pgTable(
  "cart_items",
  {
    id: serial("id").primaryKey(),
    cartId: integer("cart_id").notNull().references(() => carts.id, { onDelete: "cascade" }),
    productId: integer("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    variantId: integer("variant_id").references(() => productVariants.id, { onDelete: "set null" }),
    quantity: integer("quantity").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("cart_items_cart_idx").on(t.cartId)],
);

export const favorites = pgTable(
  "favorites",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    productId: integer("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("favorites_uq").on(t.userId, t.productId)],
);

/* --------------------------------------------------------------- orders */

export const orders = pgTable(
  "orders",
  {
    id: serial("id").primaryKey(),
    orderNumber: text("order_number").notNull(),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
    status: orderStatusEnum("status").notNull().default("awaiting_payment"),
    subtotalCents: integer("subtotal_cents").notNull().default(0),
    discountCents: integer("discount_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull().default(0),
    commissionRate: numeric("commission_rate", { precision: 5, scale: 2 }).notNull().default("10.00"),
    commissionCents: integer("commission_cents").notNull().default(0),
    sellerEarningsCents: integer("seller_earnings_cents").notNull().default(0),
    promoCodeId: integer("promo_code_id"),
    paymentStatus: paymentStatusEnum("payment_status").notNull().default("created"),
    idempotencyKey: text("idempotency_key"),
    deliveryInfo: text("delivery_info"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("orders_number_uq").on(t.orderNumber),
    uniqueIndex("orders_idempotency_uq").on(t.idempotencyKey),
    index("orders_user_idx").on(t.userId),
    index("orders_status_idx").on(t.status),
  ],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    productId: integer("product_id").references(() => products.id, { onDelete: "set null" }),
    variantId: integer("variant_id").references(() => productVariants.id, { onDelete: "set null" }),
    sellerId: integer("seller_id").references(() => sellerProfiles.id, { onDelete: "set null" }),
    productTitle: text("product_title").notNull(),
    variantName: text("variant_name"),
    productImage: text("product_image"),
    deliveryType: deliveryTypeEnum("delivery_type").notNull().default("code"),
    quantity: integer("quantity").notNull().default(1),
    unitPriceCents: integer("unit_price_cents").notNull(),
    totalCents: integer("total_cents").notNull(),
    discountCents: integer("discount_cents").notNull().default(0),
    commissionRate: numeric("commission_rate", { precision: 5, scale: 2 }).notNull().default("10.00"),
    commissionCents: integer("commission_cents").notNull().default(0),
    sellerEarningsCents: integer("seller_earnings_cents").notNull().default(0),
    status: orderItemStatusEnum("status").notNull().default("awaiting_payment"),
    deliveryContent: text("delivery_content"),
    deliveryFileUrl: text("delivery_file_url"),
    deliveryFileToken: text("delivery_file_token"),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("order_items_order_idx").on(t.orderId), index("order_items_seller_idx").on(t.sellerId)],
);

export const orderEvents = pgTable(
  "order_events",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    actorId: integer("actor_id"),
    message: text("message"),
    meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("order_events_order_idx").on(t.orderId)],
);

/* ------------------------------------------------------------- payments */

export const paymentTransactions = pgTable(
  "payment_transactions",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "restrict" }),
    provider: text("provider").notNull().default("test"),
    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").notNull().default("RUB"),
    status: paymentStatusEnum("status").notNull().default("created"),
    testMode: boolean("test_mode").notNull().default(true),
    idempotencyKey: text("idempotency_key"),
    externalId: text("external_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("payment_idempotency_uq").on(t.idempotencyKey),
    index("payment_order_idx").on(t.orderId),
    index("payment_user_idx").on(t.userId),
  ],
);

export const paymentEvents = pgTable(
  "payment_events",
  {
    id: serial("id").primaryKey(),
    transactionId: integer("transaction_id").notNull().references(() => paymentTransactions.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("payment_events_tx_idx").on(t.transactionId)],
);

export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id"),
    sellerId: integer("seller_id"),
    orderId: integer("order_id"),
    type: ledgerTypeEnum("type").notNull(),
    amountCents: integer("amount_cents").notNull(),
    description: text("description"),
    meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ledger_order_idx").on(t.orderId), index("ledger_type_idx").on(t.type)],
);

/* --------------------------------------------------- reviews and reports */

export const reviews = pgTable(
  "reviews",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    orderItemId: integer("order_item_id").references(() => orderItems.id, { onDelete: "cascade" }),
    productId: integer("product_id").references(() => products.id, { onDelete: "set null" }),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    sellerId: integer("seller_id").references(() => sellerProfiles.id, { onDelete: "cascade" }),
    rating: integer("rating").notNull(),
    text: text("text"),
    sellerReply: text("seller_reply"),
    sellerRepliedAt: timestamp("seller_replied_at", { withTimezone: true }),
    isHidden: boolean("is_hidden").notNull().default(false),
    hiddenReason: text("hidden_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("reviews_order_item_uq").on(t.orderItemId),
    index("reviews_product_idx").on(t.productId),
    index("reviews_seller_idx").on(t.sellerId),
  ],
);

export const reviewReports = pgTable(
  "review_reports",
  {
    id: serial("id").primaryKey(),
    reviewId: integer("review_id").notNull().references(() => reviews.id, { onDelete: "cascade" }),
    reporterId: integer("reporter_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    reason: text("reason").notNull(),
    status: reportStatusEnum("status").notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("review_reports_status_idx").on(t.status)],
);

/* ------------------------------------------------------------- disputes */

export const disputes = pgTable(
  "disputes",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    openedById: integer("opened_by_id").notNull().references(() => users.id, { onDelete: "restrict" }),
    reason: disputeReasonEnum("reason").notNull(),
    description: text("description").notNull(),
    evidenceUrl: text("evidence_url"),
    status: disputeStatusEnum("status").notNull().default("open"),
    resolution: disputeResolutionEnum("resolution"),
    resolutionNote: text("resolution_note"),
    resolvedById: integer("resolved_by_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [index("disputes_status_idx").on(t.status), index("disputes_order_idx").on(t.orderId)],
);

export const disputeMessages = pgTable(
  "dispute_messages",
  {
    id: serial("id").primaryKey(),
    disputeId: integer("dispute_id").notNull().references(() => disputes.id, { onDelete: "cascade" }),
    authorId: integer("author_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    authorRole: text("author_role").notNull().default("buyer"),
    message: text("message").notNull(),
    attachmentUrl: text("attachment_url"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("dispute_messages_dispute_idx").on(t.disputeId)],
);

/* ------------------------------------------------------------- support */

export const supportTickets = pgTable(
  "support_tickets",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    category: text("category").notNull().default("other"),
    subject: text("subject").notNull(),
    description: text("description").notNull(),
    status: ticketStatusEnum("status").notNull().default("open"),
    assigneeId: integer("assignee_id"),
    orderNumber: text("order_number"),
    attachmentUrl: text("attachment_url"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("tickets_status_idx").on(t.status), index("tickets_user_idx").on(t.userId)],
);

export const supportMessages = pgTable(
  "support_messages",
  {
    id: serial("id").primaryKey(),
    ticketId: integer("ticket_id").notNull().references(() => supportTickets.id, { onDelete: "cascade" }),
    authorId: integer("author_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    isStaff: boolean("is_staff").notNull().default(false),
    message: text("message").notNull(),
    attachmentUrl: text("attachment_url"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("support_messages_ticket_idx").on(t.ticketId)],
);

/* --------------------------------------------------- promo and referrals */

export const promoCodes = pgTable(
  "promo_codes",
  {
    id: serial("id").primaryKey(),
    ownerId: integer("owner_id").references(() => sellerProfiles.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    discountType: promoTypeEnum("discount_type").notNull().default("percent"),
    value: integer("value").notNull(),
    maxUses: integer("max_uses").notNull().default(0),
    usedCount: integer("used_count").notNull().default(0),
    perUserLimit: integer("per_user_limit").notNull().default(1),
    minOrderCents: integer("min_order_cents").notNull().default(0),
    productId: integer("product_id").references(() => products.id, { onDelete: "cascade" }),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("promo_code_uq").on(t.code)],
);

export const promoRedemptions = pgTable(
  "promo_redemptions",
  {
    id: serial("id").primaryKey(),
    promoCodeId: integer("promo_code_id").notNull().references(() => promoCodes.id, { onDelete: "cascade" }),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    orderId: integer("order_id").references(() => orders.id, { onDelete: "cascade" }),
    discountCents: integer("discount_cents").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("promo_redemptions_promo_idx").on(t.promoCodeId, t.userId)],
);

export const referrals = pgTable(
  "referrals",
  {
    id: serial("id").primaryKey(),
    referrerId: integer("referrer_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    refereeId: integer("referee_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("registered"),
    rewardPoints: integer("reward_points").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("referrals_referee_uq").on(t.refereeId)],
);

export const referralClicks = pgTable("referral_clicks", {
  id: serial("id").primaryKey(),
  code: text("code").notNull(),
  ip: text("ip"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/* --------------------------------------------------------- notifications */

export const notifications = pgTable(
  "notifications",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    type: notificationTypeEnum("type").notNull().default("system"),
    title: text("title").notNull(),
    body: text("body"),
    link: text("link"),
    isRead: boolean("is_read").notNull().default(false),
    telegramSent: boolean("telegram_sent").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("notifications_user_idx").on(t.userId, t.isRead)],
);

/* ------------------------------------------------------ ads and merchandising */

export const advertisements = pgTable("advertisements", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  imageUrl: text("image_url"),
  linkUrl: text("link_url"),
  placement: adPlacementEnum("placement").notNull().default("home_hero"),
  status: adStatusEnum("status").notNull().default("active"),
  weight: integer("weight").notNull().default(1),
  impressions: integer("impressions").notNull().default(0),
  clicks: integer("clicks").notNull().default(0),
  sellerId: integer("seller_id").references(() => sellerProfiles.id, { onDelete: "set null" }),
  priceCents: integer("price_cents"),
  startsAt: timestamp("starts_at", { withTimezone: true }),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const homeBanners = pgTable("home_banners", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  subtitle: text("subtitle"),
  imageUrl: text("image_url"),
  linkUrl: text("link_url"),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const collections = pgTable(
  "collections",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    subtitle: text("subtitle"),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    productIds: jsonb("product_ids").$type<number[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("collections_slug_uq").on(t.slug)],
);

/* ---------------------------------------------- moderation / audit / misc */

export const moderationActions = pgTable("moderation_actions", {
  id: serial("id").primaryKey(),
  productId: integer("product_id").references(() => products.id, { onDelete: "set null" }),
  reviewId: integer("review_id").references(() => reviews.id, { onDelete: "set null" }),
  moderatorId: integer("moderator_id").notNull(),
  action: text("action").notNull(),
  reason: text("reason"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: serial("id").primaryKey(),
    actorId: integer("actor_id"),
    actorName: text("actor_name"),
    action: text("action").notNull(),
    objectType: text("object_type").notNull(),
    objectId: text("object_id"),
    before: jsonb("before").$type<Record<string, unknown> | null>(),
    after: jsonb("after").$type<Record<string, unknown> | null>(),
    context: jsonb("context").$type<Record<string, unknown>>().notNull().default({}),
    hash: text("hash"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_created_idx").on(t.createdAt), index("audit_object_idx").on(t.objectType, t.objectId)],
);

export const platformSettings = pgTable("platform_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<unknown>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const aiModerationJobs = pgTable(
  "ai_moderation_jobs",
  {
    id: serial("id").primaryKey(),
    productId: integer("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    status: aiJobStatusEnum("status").notNull().default("pending"),
    trigger: text("trigger").notNull().default("publish"),
    attempts: integer("attempts").notNull().default(0),
    model: text("model"),
    error: text("error"),
    durationMs: integer("duration_ms"),
    costUsd: numeric("cost_usd", { precision: 10, scale: 6 }),
    contentHash: text("content_hash"),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ai_jobs_product_idx").on(t.productId), index("ai_jobs_status_idx").on(t.status)],
);

export const aiModerationResults = pgTable(
  "ai_moderation_results",
  {
    id: serial("id").primaryKey(),
    jobId: integer("job_id").notNull().references(() => aiModerationJobs.id, { onDelete: "cascade" }),
    productId: integer("product_id").notNull(),
    status: aiResultStatusEnum("status").notNull(),
    problemCategory: text("problem_category"),
    explanation: text("explanation"),
    violations: jsonb("violations").$type<string[]>().notNull().default([]),
    confidence: numeric("confidence", { precision: 4, scale: 3 }),
    recommendations: jsonb("recommendations").$type<string[]>().notNull().default([]),
    improvedDescription: text("improved_description"),
    model: text("model"),
    raw: jsonb("raw").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ai_results_product_idx").on(t.productId)],
);

export type User = typeof users.$inferSelect;
export type Product = typeof products.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type OrderItem = typeof orderItems.$inferSelect;
export type SellerProfile = typeof sellerProfiles.$inferSelect;
export type AiModerationResult = typeof aiModerationResults.$inferSelect;
