import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { advertisements, collections, homeBanners, productCategories, products } from "@/db/schema";
import { handle, ok } from "@/server/http";
import { listProducts, topSellers } from "@/server/products";
import { getPlatformConfig } from "@/server/settings";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handle(async () => {
    const url = new URL(req.url);
    const viewedIds = (url.searchParams.get("viewed") ?? "")
      .split(",")
      .map((v) => Number(v))
      .filter((v) => Number.isFinite(v) && v > 0)
      .slice(0, 8);

    const [categories, banners, ads, collectionRows, popular, fresh, discounted, sellers, platform] = await Promise.all([
      db.select().from(productCategories).where(eq(productCategories.isActive, true)).orderBy(asc(productCategories.sortOrder)),
      db.select().from(homeBanners).where(eq(homeBanners.isActive, true)).orderBy(asc(homeBanners.sortOrder)).limit(6),
      db.select().from(advertisements).where(eq(advertisements.status, "active")).orderBy(desc(advertisements.weight)).limit(4),
      db.select().from(collections).where(eq(collections.isActive, true)).orderBy(asc(collections.sortOrder)).limit(5),
      listProducts({ sort: "popular", limit: 8 }),
      listProducts({ sort: "new", limit: 8 }),
      listProducts({ sort: "popular", discounted: true, limit: 8 }),
      topSellers(6),
      getPlatformConfig(),
    ]);

    const collectionItems = await Promise.all(
      collectionRows.map(async (collection) => {
        const items = collection.productIds.length
          ? await db
              .select()
              .from(products)
              .where(and(eq(products.status, "approved"), sql`${products.id} = any(${sql.raw(`array[${collection.productIds.map((id) => Number(id)).join(",")}]::int[]`)})`))
              .limit(8)
          : [];
        return {
          id: collection.id,
          slug: collection.slug,
          title: collection.title,
          subtitle: collection.subtitle,
          products: items.map((p) => ({ id: p.id, title: p.title, priceCents: p.priceCents, image: null })),
        };
      }),
    );

    let recentlyViewed: Awaited<ReturnType<typeof listProducts>>["items"] = [];
    if (viewedIds.length) {
      const result = await listProducts({ limit: 8, page: 1 }, { onlyApproved: false });
      recentlyViewed = result.items.filter((item) => viewedIds.includes(item.id)).slice(0, 8);
    }

    const blocks = (await import("@/db/schema")).platformSettings;
    void blocks;

    return ok({
      categories: categories.map((c) => ({
        id: c.id,
        parentId: c.parentId,
        slug: c.slug,
        nameRu: c.nameRu,
        nameEn: c.nameEn,
        icon: c.icon,
      })),
      banners,
      ads: ads.map((a) => ({ id: a.id, title: a.title, imageUrl: a.imageUrl, linkUrl: a.linkUrl, placement: a.placement })),
      collections: collectionItems,
      popular: popular.items,
      fresh: fresh.items,
      discounted: discounted.items,
      sellers,
      recentlyViewed,
      announcement: platform.announcement,
      promotionNote: "Реальные списания за рекламу отключены до подключения платёжного провайдера.",
    });
  });
}
