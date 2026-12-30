import { and, asc, count, desc, eq, gte, ilike, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  favorites,
  productCategories,
  productDeliveryItems,
  productImages,
  productVariants,
  products,
  reviews,
  sellerProfiles,
  users,
} from "@/db/schema";
import { ApiError } from "@/server/http";
import { contentHash } from "@/server/ai/service";

export type ProductPayload = {
  title: string;
  shortDescription?: string | null;
  description: string;
  categoryId?: number | null;
  deliveryType: "auto" | "manual" | "file" | "code" | "service";
  priceCents: number;
  oldPriceCents?: number | null;
  attributes?: Record<string, string>;
  saleTerms?: string | null;
  images?: string[];
  variants?: { name: string; description?: string; priceCents: number; oldPriceCents?: number | null; stock: number; attributes?: Record<string, string> }[];
  deliveryItems?: string[];
};

export type CatalogQuery = {
  q?: string;
  categoryId?: number;
  includeChildren?: boolean;
  minPrice?: number;
  maxPrice?: number;
  deliveryType?: string;
  minSellerRating?: number;
  inStock?: boolean;
  discounted?: boolean;
  sellerId?: number;
  sort?: "popular" | "price_asc" | "price_desc" | "rating" | "new";
  page?: number;
  limit?: number;
};

export type CatalogProduct = {
  id: number;
  title: string;
  shortDescription: string | null;
  priceCents: number;
  oldPriceCents: number | null;
  currency: string;
  image: string | null;
  deliveryType: string;
  stock: number;
  ratingAvg: string;
  ratingCount: number;
  salesCount: number;
  status: string;
  isPromoted: boolean;
  createdAt: string;
  sellerId: number;
  sellerName: string;
  sellerSlug: string;
  sellerRating: string;
  categorySlug: string | null;
  categoryNameRu: string | null;
};

export async function resolveCategoryIds(categoryId: number): Promise<number[]> {
  const rows = await db.select().from(productCategories);
  const ids: number[] = [];
  const walk = (id: number) => {
    ids.push(id);
    for (const row of rows) if (row.parentId === id) walk(row.id);
  };
  walk(categoryId);
  return ids;
}

export async function listProducts(query: CatalogQuery, opts: { onlyApproved?: boolean } = {}) {
  const conditions = [isNull(products.deletedAt)];
  if (opts.onlyApproved !== false) conditions.push(eq(products.status, "approved"));

  if (query.q) {
    const term = `%${query.q.trim()}%`;
    conditions.push(
      or(
        ilike(products.title, term),
        ilike(products.shortDescription, term),
        ilike(products.description, term),
        ilike(sellerProfiles.displayName, term),
      )!,
    );
  }
  if (query.categoryId) {
    const ids = await resolveCategoryIds(query.categoryId);
    conditions.push(inArray(products.categoryId, ids));
  }
  if (query.minPrice != null) conditions.push(gte(products.priceCents, query.minPrice));
  if (query.maxPrice != null) conditions.push(lte(products.priceCents, query.maxPrice));
  if (query.deliveryType) conditions.push(eq(products.deliveryType, query.deliveryType as "auto"));
  if (query.minSellerRating != null) conditions.push(gte(sellerProfiles.ratingAvg, String(query.minSellerRating)));
  if (query.inStock) conditions.push(gte(products.stock, 1));
  if (query.discounted) conditions.push(sql`${products.oldPriceCents} > ${products.priceCents}`);
  if (query.sellerId) conditions.push(eq(products.sellerId, query.sellerId));

  const orderBy = (() => {
    switch (query.sort) {
      case "price_asc":
        return [desc(products.isPromoted), asc(products.priceCents)];
      case "price_desc":
        return [desc(products.isPromoted), desc(products.priceCents)];
      case "rating":
        return [desc(products.ratingAvg)];
      case "new":
        return [desc(products.createdAt)];
      default:
        return [desc(products.isPromoted), desc(products.salesCount), desc(products.ratingAvg), desc(products.createdAt)];
    }
  })();

  const page = query.page ?? 1;
  const limit = query.limit ?? 20;

  const rows = await db
    .select({
      product: products,
      seller: sellerProfiles,
      category: productCategories,
    })
    .from(products)
    .leftJoin(sellerProfiles, eq(products.sellerId, sellerProfiles.id))
    .leftJoin(productCategories, eq(products.categoryId, productCategories.id))
    .where(and(...conditions))
    .orderBy(...orderBy)
    .limit(limit)
    .offset((page - 1) * limit);

  const [{ total }] = await db
    .select({ total: count() })
    .from(products)
    .leftJoin(sellerProfiles, eq(products.sellerId, sellerProfiles.id))
    .where(and(...conditions));

  const items: CatalogProduct[] = [];
  for (const row of rows) {
    const [image] = await db
      .select()
      .from(productImages)
      .where(eq(productImages.productId, row.product.id))
      .orderBy(asc(productImages.sortOrder))
      .limit(1);
    items.push({
      id: row.product.id,
      title: row.product.title,
      shortDescription: row.product.shortDescription,
      priceCents: row.product.priceCents,
      oldPriceCents: row.product.oldPriceCents,
      currency: row.product.currency,
      image: image?.url ?? null,
      deliveryType: row.product.deliveryType,
      stock: row.product.stock,
      ratingAvg: row.product.ratingAvg,
      ratingCount: row.product.ratingCount,
      salesCount: row.product.salesCount,
      status: row.product.status,
      isPromoted: row.product.isPromoted,
      createdAt: row.product.createdAt.toISOString(),
      sellerId: row.seller?.id ?? 0,
      sellerName: row.seller?.displayName ?? "LumoGo",
      sellerSlug: row.seller?.slug ?? "",
      sellerRating: row.seller?.ratingAvg ?? "0",
      categorySlug: row.category?.slug ?? null,
      categoryNameRu: row.category?.nameRu ?? null,
    });
  }

  return { items, total: Number(total), page, limit, pages: Math.max(1, Math.ceil(Number(total) / limit)) };
}

export async function getProductDetail(id: number, viewerId?: number) {
  const [row] = await db
    .select({ product: products, seller: sellerProfiles, sellerUser: users, category: productCategories })
    .from(products)
    .leftJoin(sellerProfiles, eq(products.sellerId, sellerProfiles.id))
    .leftJoin(users, eq(sellerProfiles.userId, users.id))
    .leftJoin(productCategories, eq(products.categoryId, productCategories.id))
    .where(and(eq(products.id, id), isNull(products.deletedAt)))
    .limit(1);
  if (!row) throw new ApiError(404, "product_not_found", "Товар не найден");

  const images = await db.select().from(productImages).where(eq(productImages.productId, id)).orderBy(asc(productImages.sortOrder));
  const variants = await db.select().from(productVariants).where(eq(productVariants.productId, id)).orderBy(asc(productVariants.id));
  const productReviews = await db
    .select({ review: reviews, user: users })
    .from(reviews)
    .leftJoin(users, eq(reviews.userId, users.id))
    .where(and(eq(reviews.productId, id), eq(reviews.isHidden, false)))
    .orderBy(desc(reviews.createdAt))
    .limit(20);

  const isFavorite = viewerId
    ? (
        await db
          .select()
          .from(favorites)
          .where(and(eq(favorites.userId, viewerId), eq(favorites.productId, id)))
          .limit(1)
      ).length > 0
    : false;

  await db.update(products).set({ viewsCount: sql`${products.viewsCount} + 1` }).where(eq(products.id, id));

  return {
    id: row.product.id,
    title: row.product.title,
    shortDescription: row.product.shortDescription,
    description: row.product.description,
    attributes: row.product.attributes,
    deliveryType: row.product.deliveryType,
    priceCents: row.product.priceCents,
    oldPriceCents: row.product.oldPriceCents,
    currency: row.product.currency,
    stock: row.product.stock,
    status: row.product.status,
    salesCount: row.product.salesCount,
    viewsCount: row.product.viewsCount,
    ratingAvg: row.product.ratingAvg,
    ratingCount: row.product.ratingCount,
    saleTerms: row.product.saleTerms,
    createdAt: row.product.createdAt.toISOString(),
    images: images.map((i) => i.url),
    variants,
    isFavorite,
    category: row.category
      ? { id: row.category.id, slug: row.category.slug, nameRu: row.category.nameRu, nameEn: row.category.nameEn }
      : null,
    seller: row.seller
      ? {
          id: row.seller.id,
          displayName: row.seller.displayName,
          slug: row.seller.slug,
          about: row.seller.about,
          logoUrl: row.seller.logoUrl,
          bannerUrl: row.seller.bannerUrl,
          ratingAvg: row.seller.ratingAvg,
          ratingCount: row.seller.ratingCount,
          salesCount: row.seller.salesCount,
          createdAt: row.seller.createdAt.toISOString(),
          username: row.sellerUser?.username ?? null,
        }
      : null,
    reviews: productReviews.map((r) => ({
      id: r.review.id,
      rating: r.review.rating,
      text: r.review.text,
      sellerReply: r.review.sellerReply,
      createdAt: r.review.createdAt.toISOString(),
      authorName: r.user?.firstName || r.user?.username || "Покупатель",
      authorPhoto: r.user?.photoUrl ?? null,
    })),
  };
}

/** Replaces images / variants / delivery pool atomically for a product. */
export async function applyProductRelations(productId: number, payload: ProductPayload, isCreate: boolean) {
  if (payload.images) {
    await db.delete(productImages).where(eq(productImages.productId, productId));
    if (payload.images.length) {
      await db.insert(productImages).values(
        payload.images.filter(Boolean).map((url, index) => ({ productId, url, sortOrder: index })),
      );
    }
  }
  if (payload.variants) {
    await db.delete(productVariants).where(eq(productVariants.productId, productId));
    if (payload.variants.length) {
      await db.insert(productVariants).values(
        payload.variants.map((v) => ({
          productId,
          name: v.name,
          description: v.description ?? null,
          attributes: v.attributes ?? {},
          priceCents: v.priceCents,
          oldPriceCents: v.oldPriceCents ?? null,
          stock: v.stock,
        })),
      );
    }
  }
  if (payload.deliveryItems) {
    await db.delete(productDeliveryItems).where(eq(productDeliveryItems.productId, productId));
    const items = payload.deliveryItems.filter((item) => item.trim().length > 0);
    if (items.length) {
      await db.insert(productDeliveryItems).values(
        items.map((content) => ({
          productId,
          kind: payload.deliveryType === "file" ? ("file" as const) : ("code" as const),
          content,
        })),
      );
    }
  }
}

export function computeProductFields(payload: ProductPayload) {
  const variantStock = payload.variants?.length ? payload.variants.reduce((sum, v) => sum + (v.stock || 0), 0) : null;
  return {
    title: payload.title.trim(),
    shortDescription: payload.shortDescription ?? null,
    description: payload.description ?? "",
    categoryId: payload.categoryId ?? null,
    deliveryType: payload.deliveryType,
    priceCents: payload.priceCents,
    oldPriceCents: payload.oldPriceCents ?? null,
    attributes: payload.attributes ?? {},
    saleTerms: payload.saleTerms ?? null,
    stock: variantStock ?? payload.variants?.length ?? 0,
  };
}

export function computeHashForPayload(payload: ProductPayload, images: string[]) {
  return contentHash({
    title: payload.title,
    shortDescription: payload.shortDescription ?? "",
    description: payload.description ?? "",
    categoryId: payload.categoryId ?? null,
    deliveryType: payload.deliveryType,
    attributes: payload.attributes ?? {},
    images,
    variants: (payload.variants ?? []).map((v) => ({ name: v.name, priceCents: v.priceCents })),
  });
}

export async function ensureSellerOwnership(sellerId: number, productId: number) {
  const [product] = await db
    .select()
    .from(products)
    .where(and(eq(products.id, productId), eq(products.sellerId, sellerId), ne(products.status, "archived")))
    .limit(1);
  if (!product) throw new ApiError(404, "product_not_found", "Товар не найден или не принадлежит продавцу");
  return product;
}

export async function sellerAnalytics(sellerId: number) {
  const rows = await db
    .select({ product: products })
    .from(products)
    .where(and(eq(products.sellerId, sellerId), isNull(products.deletedAt)));
  const productIds = rows.map((r) => r.product.id);
  const stats = productIds.length
    ? await db
        .select({
          ordersCount: sql<number>`count(distinct order_id)::int`,
          revenue: sql<number>`coalesce(sum(${sql.raw("total_cents")}),0)::int`,
          commission: sql<number>`coalesce(sum(${sql.raw("commission_cents")}),0)::int`,
          earnings: sql<number>`coalesce(sum(${sql.raw("seller_earnings_cents")}),0)::int`,
        })
        .from(sql`order_items`)
        .where(sql`seller_id = ${sellerId} and status in ('completed','awaiting_confirmation','processing','paid_test')`)
    : [{ ordersCount: 0, revenue: 0, commission: 0, earnings: 0 }];

  const daily = await db
    .select({
      day: sql<string>`to_char(date_trunc('day', created_at), 'YYYY-MM-DD')`,
      revenue: sql<number>`coalesce(sum(total_cents),0)::int`,
      orders: sql<number>`count(*)::int`,
    })
    .from(sql`order_items`)
    .where(sql`seller_id = ${sellerId} and created_at > now() - interval '14 days'`)
    .groupBy(sql`date_trunc('day', created_at)`)
    .orderBy(sql`date_trunc('day', created_at)`);

  return {
    productsCount: rows.length,
    publishedCount: rows.filter((r) => r.product.status === "approved").length,
    moderationCount: rows.filter((r) => r.product.status === "pending" || r.product.status === "needs_edit").length,
    ordersCount: Number(stats[0]?.ordersCount ?? 0),
    revenueCents: Number(stats[0]?.revenue ?? 0),
    commissionCents: Number(stats[0]?.commission ?? 0),
    earningsCents: Number(stats[0]?.earnings ?? 0),
    daily: daily.map((d) => ({ day: d.day, revenueCents: Number(d.revenue), orders: Number(d.orders) })),
    topProducts: [...rows].sort((a, b) => b.product.salesCount - a.product.salesCount).slice(0, 5),
  };
}

export async function topSellers(limit = 6) {
  const rows = await db
    .select({ seller: sellerProfiles, user: users })
    .from(sellerProfiles)
    .leftJoin(users, eq(sellerProfiles.userId, users.id))
    .where(eq(sellerProfiles.status, "approved"))
    .orderBy(desc(sellerProfiles.salesCount), desc(sellerProfiles.ratingAvg))
    .limit(limit);
  return rows.map((r) => ({
    id: r.seller.id,
    displayName: r.seller.displayName,
    slug: r.seller.slug,
    logoUrl: r.seller.logoUrl,
    about: r.seller.about,
    ratingAvg: r.seller.ratingAvg,
    ratingCount: r.seller.ratingCount,
    salesCount: r.seller.salesCount,
    username: r.user?.username ?? null,
  }));
}

export async function publicStore(sellerIdOrSlug: string) {
  const isNumeric = /^\d+$/.test(sellerIdOrSlug);
  const [seller] = await db
    .select()
    .from(sellerProfiles)
    .where(isNumeric ? eq(sellerProfiles.id, Number(sellerIdOrSlug)) : eq(sellerProfiles.slug, sellerIdOrSlug))
    .limit(1);
  if (!seller) throw new ApiError(404, "seller_not_found", "Магазин не найден");
  const catalog = await listProducts({ sellerId: seller.id, limit: 40 });
  const sellerReviews = await db
    .select({ review: reviews, user: users, product: products })
    .from(reviews)
    .leftJoin(users, eq(reviews.userId, users.id))
    .leftJoin(products, eq(reviews.productId, products.id))
    .where(and(eq(reviews.sellerId, seller.id), eq(reviews.isHidden, false)))
    .orderBy(desc(reviews.createdAt))
    .limit(10);
  return {
    seller: {
      id: seller.id,
      displayName: seller.displayName,
      slug: seller.slug,
      about: seller.about,
      logoUrl: seller.logoUrl,
      bannerUrl: seller.bannerUrl,
      ratingAvg: seller.ratingAvg,
      ratingCount: seller.ratingCount,
      salesCount: seller.salesCount,
      createdAt: seller.createdAt.toISOString(),
      status: seller.status,
    },
    products: catalog.items,
    reviews: sellerReviews.map((r) => ({
      id: r.review.id,
      rating: r.review.rating,
      text: r.review.text,
      createdAt: r.review.createdAt.toISOString(),
      authorName: r.user?.firstName || r.user?.username || "Покупатель",
      productTitle: r.product?.title ?? null,
    })),
  };
}
