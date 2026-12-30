import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { supportMessages, supportTickets } from "@/db/schema";
import { ApiError, handle, ok, pagination, readJson, requireUser } from "@/server/http";
import { notify } from "@/server/notifications";
import { recordAudit } from "@/server/audit";

export const dynamic = "force-dynamic";

const CATEGORIES = ["orders", "payment", "sellers", "products", "technical", "other"];

export async function GET(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const isStaff = user.roles.includes("admin") || user.roles.includes("moderator");
    const { page, limit, offset } = pagination(new URL(req.url), 30);
    const conditions = isStaff ? [] : [eq(supportTickets.userId, user.id)];
    const rows = await db
      .select()
      .from(supportTickets)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(supportTickets.updatedAt))
      .limit(limit)
      .offset(offset);
    const messages = await db.select().from(supportMessages);
    return ok({
      items: rows.map((t) => ({
        ...t,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
        messages: messages.filter((m) => m.ticketId === t.id).map((m) => ({ ...m, createdAt: m.createdAt.toISOString() })),
      })),
      isStaff,
    });
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const body = await readJson<{ category?: string; subject: string; description: string; orderNumber?: string; attachmentUrl?: string }>(req);
    if (!body.subject?.trim() || !body.description?.trim()) {
      throw new ApiError(400, "invalid_payload", "Заполните тему и описание обращения");
    }
    const category = CATEGORIES.includes(body.category ?? "") ? body.category! : "other";
    const [ticket] = await db
      .insert(supportTickets)
      .values({
        userId: user.id,
        category,
        subject: body.subject.slice(0, 200),
        description: body.description.slice(0, 4000),
        orderNumber: body.orderNumber,
        attachmentUrl: body.attachmentUrl,
      })
      .returning();
    await db.insert(supportMessages).values({
      ticketId: ticket.id,
      authorId: user.id,
      isStaff: false,
      message: body.description.slice(0, 4000),
      attachmentUrl: body.attachmentUrl,
    });
    await notify({
      userId: user.id,
      type: "support",
      title: "Обращение создано",
      body: `Тема: ${ticket.subject}`,
      link: `/support?ticket=${ticket.id}`,
    });
    return ok({ ticket: { ...ticket, createdAt: ticket.createdAt.toISOString() } });
  });
}

export async function PATCH(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const body = await readJson<{ ticketId: number; message?: string; status?: string }>(req);
    const [ticket] = await db.select().from(supportTickets).where(eq(supportTickets.id, Number(body.ticketId))).limit(1);
    if (!ticket) throw new ApiError(404, "ticket_not_found", "Обращение не найдено");
    const isStaff = user.roles.includes("admin") || user.roles.includes("moderator");
    if (!isStaff && ticket.userId !== user.id) throw new ApiError(403, "forbidden", "Нет доступа к обращению");

    if (body.message) {
      await db.insert(supportMessages).values({
        ticketId: ticket.id,
        authorId: user.id,
        isStaff,
        message: body.message.slice(0, 4000),
      });
      await db.update(supportTickets).set({ updatedAt: new Date(), status: isStaff ? "waiting_user" : "open" }).where(eq(supportTickets.id, ticket.id));
      await notify({
        userId: isStaff ? ticket.userId : user.id,
        type: "support",
        title: isStaff ? `Ответ поддержки: ${ticket.subject}` : "Новое сообщение в обращении",
        body: body.message.slice(0, 200),
        link: `/support?ticket=${ticket.id}`,
      });
    }
    if (body.status && isStaff) {
      const allowed = ["open", "in_progress", "waiting_user", "resolved", "closed"] as const;
      const status = (allowed as readonly string[]).includes(body.status) ? (body.status as (typeof allowed)[number]) : ticket.status;
      await db.update(supportTickets).set({ status, updatedAt: new Date(), assigneeId: user.id }).where(eq(supportTickets.id, ticket.id));
      await recordAudit({
        actorId: user.id,
        action: "support.status",
        objectType: "support_ticket",
        objectId: ticket.id,
        before: { status: ticket.status },
        after: { status },
      });
    }
    return ok({ updated: true });
  });
}
