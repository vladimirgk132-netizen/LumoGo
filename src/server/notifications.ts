import { eq } from "drizzle-orm";
import { db } from "@/db";
import { notifications, users } from "@/db/schema";
import { sendTelegramMessage } from "@/server/telegram";

export type NotifyInput = {
  userId: number;
  type: "order" | "delivery" | "dispute" | "review" | "product" | "support" | "system";
  title: string;
  body?: string;
  link?: string;
};

export const NOTIFICATION_LABELS: Record<string, { ru: string; en: string }> = {
  order: { ru: "Заказ", en: "Order" },
  delivery: { ru: "Выдача", en: "Delivery" },
  dispute: { ru: "Спор", en: "Dispute" },
  review: { ru: "Отзыв", en: "Review" },
  product: { ru: "Товар", en: "Product" },
  support: { ru: "Поддержка", en: "Support" },
  system: { ru: "Система", en: "System" },
};

/**
 * Creates an in-app notification and mirrors it to Telegram / e-mail depending
 * on the user's notification settings.
 */
export async function notify(input: NotifyInput): Promise<void> {
  try {
    const [user] = await db.select().from(users).where(eq(users.id, input.userId)).limit(1);
    if (!user) return;
    const settings = user.notificationSettings ?? { telegram: true, internal: true, email: false };

    await db.insert(notifications).values({
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      link: input.link,
      isRead: false,
    });

    if (settings.telegram !== false && user.telegramId && (await sendTelegramMessage(
      user.telegramId,
      `<b>LumoGo</b>\n${input.title}${input.body ? `\n\n${input.body}` : ""}${input.link ? `\n\n${input.link}` : ""}`,
    ))) {
      await db
        .update(notifications)
        .set({ telegramSent: true })
        .where(eq(notifications.userId, input.userId));
    }
  } catch (error) {
    console.error("[notify] failed", error);
  }
}
