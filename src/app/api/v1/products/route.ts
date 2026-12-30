import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { productImages, productVariants, products, sellerProfiles } from "@/db/schema";
import { ApiError, handle, ok, pagination, rateLimit, clientIp, readJson, requireUser } from "@/server/http";
import { applyProductRelations, computeProductFields, listProducts, type ProductPayload } from "@/server/products";
import { isAllowedImageUrl } from "@/server/files";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handle(async () => {
    const url = new URL(req.url);
    const { page, limit } = pagination(url);
    const q = url.searchParams.get("q") ?? undefined;
    const categoryId = url.searchParams.get("categoryId");
    const sortParam = url.searchParams.get("sort");
    const result = await listProducts({
      q,
      categoryId: categoryId ? Number(categoryId) : undefined,
      minPrice: url.searchParams.get("minPrice") ? Number(url.searchParams.get("minPrice")) : undefined,
      maxPrice: url.searchParams.get("maxPrice") ? Number(url.searchParams.get("maxPrice")) : undefined,
      deliveryType: url.searchParams.get("deliveryType") ?? undefined,
      minSellerRating: url.searchParams.get("minSellerRating") ? Number(url.searchParams.get("minSellerRating")) : undefined,
      inStock: url.searchParams.get("inStock") === "1",
      discounted: url.searchParams.get("discounted") === "1",
      sellerId: url.searchParams.get("sellerId") ? Number(url.searchParams.get("sellerId")) : undefined,
      sort: (sortParam as "popular" | undefined) ?? "popular",
      page,
      limit,
    });
    return ok(result);
  });
}

/** Seller creates a product. Products always start as DRAFT until published. */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    rateLimit(`product_create:${user.id}`, 20, 60_000);
    if (!user.seller) throw new ApiError(403, "seller_required", "Создание товара доступно продавцам");
    if (user.seller.status !== "approved") {
      throw new ApiError(403, "seller_not_approved", "Магазин ещё не прошёл проверку");
    }
    const payload = await readJson<ProductPayload>(req);
    if (!payload.title?.trim() || payload.title.trim().length < 3) {
      throw new ApiError(400, "invalid_title", "Название должно содержать минимум 3 символа");
    }
    if (!payload.priceCents || payload.priceCents < 0) throw new ApiError(400, "invalid_price", "Некорректная цена");
    for (const image of payload.images ?? []) {
      if (!isAllowedImageUrl(image)) throw new ApiError(400, "invalid_image", "Недопустимый URL изображения");
    }

    const fields = computeProductFields(payload);
    const [created] = await db
      .insert(products)
      .values({ ...fields, sellerId: user.seller.id, status: "draft" })
      .returning();

    await applyProductRelations(created.id, payload, true);
    return ok({ product: created });
  });
}

/** Seller updates a product (ownership enforced server side). */
export async function PATCH(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const body = await readJson<{ id: number } & Partial<ProductPayload>>(req);
    const [product] = await db
      .select()
      .from(products)
      .where(and(eq(products.id, body.id), eq(products.sellerId, user.seller?.id ?? -1)))
      .limit(1);
    if (!product) throw new ApiError(404, "product_not_found", "Товар не найден или недоступен");

    const images = (await db.select().from(productImages).where(eq(productImages.productId, product.id))).map((i) => i.url);
    const variants = await db.select().from(productVariants).where(eq(productVariants.productId, product.id));

    const merged: ProductPayload = {
      title: body.title ?? product.title,
      shortDescription: body.shortDescription ?? product.shortDescription,
      description: body.description ?? product.description,
      categoryId: body.categoryId ?? product.categoryId,
      deliveryType: body.deliveryType ?? product.deliveryType,
      priceCents: body.priceCents ?? product.priceCents,
      oldPriceCents: body.oldPriceCents ?? product.oldPriceCents,
      attributes: body.attributes ?? product.attributes,
      saleTerms: body.saleTerms ?? product.saleTerms,
      images: body.images ?? images,
      variants: body.variants ?? variants.map((v) => ({ name: v.name, description: v.description ?? undefined, priceCents: v.priceCents, oldPriceCents: v.oldPriceCents, stock: v.stock, attributes: v.attributes })),
      deliveryItems: body.deliveryItems,
    };
    const fields = computeProductFields(merged);
    const [updated] = await db
      .update(products)
      .set({ ...fields, updatedAt: new Date() })
      .where(eq(products.id, product.id))
      .returning();
    await applyProductRelations(product.id, merged, false);

    const [seller] = await db.select().from(sellerProfiles).where(eq(sellerProfiles.id, product.sellerId)).limit(1);
    return ok({ product: updated, sellerSlug: seller?.slug ?? null });
  });
}

export async function DELETE(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const id = Number(new URL(req.url).searchParams.get("id"));
    if (!id) throw new ApiError(400, "id_required", "Не указан идентификатор товара");
    const [product] = await db
      .select()
      .from(products)
      .where(and(eq(products.id, id), eq(products.sellerId, user.seller?.id ?? -1)))
      .limit(1);
    if (!product) throw new ApiError(404, "product_not_found", "Товар не найден");
    await db.update(products).set({ deletedAt: new Date(), status: "archived" }).where(eq(products.id, id));
    return ok({ deleted: true });
  });
}
