import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { productCategories } from "@/db/schema";
import { handle, ok, readJson, requireRole } from "@/server/http";
import { recordAudit } from "@/server/audit";

export const dynamic = "force-dynamic";

export type CategoryNode = {
  id: number;
  parentId: number | null;
  slug: string;
  nameRu: string;
  nameEn: string;
  icon: string | null;
  children: CategoryNode[];
};

export async function GET() {
  return handle(async () => {
    const rows = await db.select().from(productCategories).orderBy(asc(productCategories.sortOrder), asc(productCategories.id));
    const nodes: CategoryNode[] = rows.map((r) => ({
      id: r.id,
      parentId: r.parentId,
      slug: r.slug,
      nameRu: r.nameRu,
      nameEn: r.nameEn,
      icon: r.icon,
      children: [],
    }));
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const roots: CategoryNode[] = [];
    for (const node of nodes) {
      if (node.parentId && byId.has(node.parentId)) byId.get(node.parentId)!.children.push(node);
      else roots.push(node);
    }
    return ok({ categories: roots, flat: nodes.map(({ children, ...rest }) => rest) });
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireRole(req, "admin");
    const body = await readJson<{
      slug: string;
      nameRu: string;
      nameEn: string;
      icon?: string;
      parentId?: number | null;
      sortOrder?: number;
    }>(req);
    const [created] = await db
      .insert(productCategories)
      .values({
        slug: body.slug,
        nameRu: body.nameRu,
        nameEn: body.nameEn,
        icon: body.icon,
        parentId: body.parentId ?? null,
        sortOrder: body.sortOrder ?? 0,
      })
      .returning();
    await recordAudit({
      actorId: user.id,
      action: "category.create",
      objectType: "product_category",
      objectId: created.id,
      after: { slug: created.slug, nameRu: created.nameRu },
    });
    return ok({ category: created });
  });
}

export async function PATCH(req: Request) {
  return handle(async () => {
    const user = await requireRole(req, "admin");
    const body = await readJson<{ id: number; nameRu?: string; nameEn?: string; isActive?: boolean; sortOrder?: number; parentId?: number | null }>(req);
    const [before] = await db.select().from(productCategories).where(eq(productCategories.id, body.id)).limit(1);
    if (!before) throw new Error("category_not_found");
    const [updated] = await db
      .update(productCategories)
      .set({
        nameRu: body.nameRu ?? before.nameRu,
        nameEn: body.nameEn ?? before.nameEn,
        isActive: body.isActive ?? before.isActive,
        sortOrder: body.sortOrder ?? before.sortOrder,
        parentId: body.parentId === undefined ? before.parentId : body.parentId,
      })
      .where(eq(productCategories.id, body.id))
      .returning();
    await recordAudit({
      actorId: user.id,
      action: "category.update",
      objectType: "product_category",
      objectId: body.id,
      before: { nameRu: before.nameRu, isActive: before.isActive, sortOrder: before.sortOrder },
      after: { nameRu: updated.nameRu, isActive: updated.isActive, sortOrder: updated.sortOrder },
    });
    return ok({ category: updated });
  });
}

export async function DELETE(req: Request) {
  return handle(async () => {
    const user = await requireRole(req, "admin");
    const id = Number(new URL(req.url).searchParams.get("id"));
    await db.delete(productCategories).where(eq(productCategories.id, id));
    await recordAudit({ actorId: user.id, action: "category.delete", objectType: "product_category", objectId: id });
    return ok({ deleted: true });
  });
}
