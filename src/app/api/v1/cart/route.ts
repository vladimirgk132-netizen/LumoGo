import { ApiError, handle, ok, readJson, requireUser } from "@/server/http";
import { addToCart, getCart, removeCartItem, updateCartItem } from "@/server/orders";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    return ok(await getCart(user.id));
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const body = await readJson<{ productId: number; variantId?: number | null; quantity?: number }>(req);
    if (!body.productId) throw new ApiError(400, "product_required", "Не указан товар");
    await addToCart(user.id, Number(body.productId), body.variantId ?? null, Math.max(1, Number(body.quantity ?? 1)));
    return ok(await getCart(user.id));
  });
}

export async function PATCH(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const body = await readJson<{ itemId: number; quantity: number }>(req);
    await updateCartItem(user.id, Number(body.itemId), Number(body.quantity));
    return ok(await getCart(user.id));
  });
}

export async function DELETE(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const itemId = Number(new URL(req.url).searchParams.get("itemId"));
    if (!itemId) throw new ApiError(400, "item_required", "Не указана позиция");
    await removeCartItem(user.id, itemId);
    return ok(await getCart(user.id));
  });
}
