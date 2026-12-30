import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { favorites, products } from "@/db/schema";
import { ApiError, handle, ok, readJson, requireUser } from "@/server/http";
import { listProducts } from "@/server/products";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const rows = await db
      .select({ productId: favorites.productId })
      .from(favorites)
      .where(eq(favorites.userId, user.id))
      .orderBy(desc(favorites.createdAt));
    const ids = rows.map((r) => r.productId);
    if (!ids.length) return ok({ items: [], ids: [] });
    const catalog = await listProducts({ limit: 100 });
    const items = catalog.items.filter((item) => ids.includes(item.id));
    return ok({ items, ids });
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const body = await readJson<{ productId: number }>(req);
    if (!body.productId) throw new ApiError(400, "product_required", "Не указан товар");
    const [product] = await db.select().from(products).where(and(eq(products.id, body.productId))).limit(1);
    if (!product) throw new ApiError(404, "product_not_found", "Товар не найден");
    return ok({ favorite: await requireToggle(user.id, body.productId) });
  });
}

async function requireToggle(userId: number, productId: number) {
  const { toggleFavorite } = await import("@/server/orders");
  return toggleFavorite(userId, productId);
}
