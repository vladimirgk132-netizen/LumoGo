import { ApiError, handle, ok, readJson, requireUser } from "@/server/http";
import { addToCart, getCart } from "@/server/orders";
import { validatePromo } from "@/server/pricing";
import { getPlatformConfig } from "@/server/settings";

export const dynamic = "force-dynamic";

/** Server-side promo validation against the current cart. */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const body = await readJson<{ code: string }>(req);
    if (!body.code?.trim()) throw new ApiError(400, "code_required", "Введите промокод");
    const platform = await getPlatformConfig();
    if (!platform.promoEnabled) throw new ApiError(403, "promo_disabled", "Промокоды временно отключены");
    const cart = await getCart(user.id);
    if (!cart.items.length) throw new ApiError(400, "cart_empty", "Корзина пуста");
    const { promo, discountCents } = await validatePromo(
      body.code,
      user.id,
      cart.items.map((line) => ({
        productId: line.productId,
        sellerId: line.sellerId,
        unitPriceCents: line.unitPriceCents,
        quantity: line.quantity,
        title: line.title,
      })),
      cart.subtotalCents,
    );
    void addToCart;
    return ok({
      promo: { id: promo.id, code: promo.code, discountType: promo.discountType, value: promo.value },
      discountCents,
      totalCents: Math.max(0, cart.subtotalCents - discountCents),
    });
  });
}
