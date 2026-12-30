import { handle, ok } from "@/server/http";
import { publicStore } from "@/server/products";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    return ok(await publicStore(id));
  });
}
