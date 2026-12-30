import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { handle, ok, readJson, requireUser } from "@/server/http";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, user.id))
      .orderBy(desc(notifications.createdAt))
      .limit(60);
    const [{ unread }] = await db
      .select({ unread: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(eq(notifications.userId, user.id), eq(notifications.isRead, false)));
    return ok({
      items: rows.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() })),
      unread: Number(unread),
    });
  });
}

export async function PATCH(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const body = await readJson<{ id?: number; all?: boolean }>(req);
    if (body.all) {
      await db.update(notifications).set({ isRead: true }).where(eq(notifications.userId, user.id));
    } else if (body.id) {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.id, Number(body.id)), eq(notifications.userId, user.id)));
    }
    return ok({ updated: true });
  });
}
