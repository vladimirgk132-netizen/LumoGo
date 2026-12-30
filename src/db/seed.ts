/**
 * Seed script: demo users, categories, sellers, products, promo codes and
 * platform settings. Run with: npx tsx src/db/seed.ts
 */
import "dotenv/config";
import { eq, sql } from "drizzle-orm";
import { db, pool } from "@/db";
import {
  homeBanners,
  productCategories,
  productDeliveryItems,
  productImages,
  productVariants,
  products,
  promoCodes,
  sellerProfiles,
  userRoles,
  users,
} from "@/db/schema";
import { setSetting } from "@/server/settings";
import { runModeration } from "@/server/ai/service";

type SeedUser = {
  key: string;
  telegramId: string;
  username: string;
  firstName: string;
  roles: ("buyer" | "seller" | "moderator" | "admin")[];
  seller?: { displayName: string; slug: string; about: string; commission?: number };
};

const seedUsers: SeedUser[] = [
  {
    key: "admin",
    telegramId: "dev_admin",
    username: "lumogo_admin",
    firstName: "Алекс",
    roles: ["admin", "moderator", "seller"],
    seller: { displayName: "LumoGo Official", slug: "lumogo-official", about: "Официальный магазин платформы LumoGo." },
  },
  {
    key: "moderator",
    telegramId: "dev_moderator",
    username: "lumogo_moderator",
    firstName: "Мария",
    roles: ["moderator"],
  },
  {
    key: "seller",
    telegramId: "dev_seller",
    username: "pixel_studio",
    firstName: "Пётр",
    roles: ["seller"],
    seller: {
      displayName: "Pixel Studio",
      slug: "pixel-studio",
      about: "Графика, дизайн-ассеты и цифровые шаблоны для проектов.",
    },
  },
  {
    key: "buyer",
    telegramId: "dev_buyer",
    username: "digital_buyer",
    firstName: "Иван",
    roles: ["buyer"],
  },
];

const categories: { slug: string; nameRu: string; nameEn: string; icon: string; children?: { slug: string; nameRu: string; nameEn: string }[] }[] = [
  {
    slug: "games",
    nameRu: "Игры",
    nameEn: "Games",
    icon: "🎮",
    children: [
      { slug: "game-keys", nameRu: "Ключи и доступы", nameEn: "Keys & access" },
      { slug: "in-game-items", nameRu: "Игровые ценности", nameEn: "In-game items" },
    ],
  },
  {
    slug: "software",
    nameRu: "Программное обеспечение",
    nameEn: "Software",
    icon: "🖥",
    children: [
      { slug: "productivity", nameRu: "Продуктивность", nameEn: "Productivity" },
      { slug: "developer-tools", nameRu: "Инструменты разработчика", nameEn: "Developer tools" },
    ],
  },
  {
    slug: "subscriptions",
    nameRu: "Подписки",
    nameEn: "Subscriptions",
    icon: "🎟",
    children: [
      { slug: "music-subscriptions", nameRu: "Музыка", nameEn: "Music" },
      { slug: "video-subscriptions", nameRu: "Видео", nameEn: "Video" },
    ],
  },
  {
    slug: "education",
    nameRu: "Обучение",
    nameEn: "Education",
    icon: "📚",
    children: [{ slug: "courses", nameRu: "Курсы", nameEn: "Courses" }],
  },
  {
    slug: "services",
    nameRu: "Цифровые услуги",
    nameEn: "Digital services",
    icon: "🛠",
    children: [
      { slug: "design-services", nameRu: "Графика и дизайн", nameEn: "Graphics & design" },
      { slug: "dev-services", nameRu: "Разработка", nameEn: "Development" },
    ],
  },
  { slug: "audio", nameRu: "Музыка и аудио", nameEn: "Music & audio", icon: "🎵" },
  { slug: "entertainment", nameRu: "Развлечения", nameEn: "Entertainment", icon: "✨" },
  { slug: "other", nameRu: "Другие цифровые товары", nameEn: "Other digital goods", icon: "📦" },
];

type SeedProduct = {
  slugKey: string;
  seller: string;
  categorySlug: string;
  title: string;
  short: string;
  description: string;
  priceCents: number;
  oldPriceCents?: number;
  deliveryType: "auto" | "manual" | "file" | "code" | "service";
  images: string[];
  attributes: Record<string, string>;
  variants?: { name: string; priceCents: number; stock: number }[];
  deliveryItems?: string[];
  promoted?: boolean;
};

const seedProducts: SeedProduct[] = [
  {
    slugKey: "lumo-ui-kit",
    seller: "seller",
    categorySlug: "design-services",
    title: "Lumo UI Kit — неоновая дизайн-система для Telegram Mini Apps",
    short: "120+ компонентов, тёмная и светлая темы, Figma + React.",
    description:
      "Готовый дизайн-кит Lumo UI для интерфейсов Telegram Mini Apps. В комплекте 120+ компонентов, токены для тёмной и светлой темы, набор иконок, примеры экранов каталога, карточки товара, корзины и кабинета продавца. Файлы поставляются в формате Figma и React/TypeScript с типизацией. Лицензия: коммерческая для одного проекта, поддержка 6 месяцев.",
    priceCents: 299000,
    oldPriceCents: 499000,
    deliveryType: "auto",
    images: ["https://images.unsplash.com/photo-1633356122544-f134324a6cee?w=800"],
    attributes: { Формат: "Figma + React/TS", Компонентов: "120+", Лицензия: "Коммерческая" },
    deliveryItems: [
      "Ссылка на скачивание архива с дизайн-китом: https://example.com/lumo-ui-kit.zip (демонстрационный контент)",
    ],
    promoted: true,
  },
  {
    slugKey: "dev-consult",
    seller: "seller",
    categorySlug: "dev-services",
    title: "Консультация по архитектуре цифрового маркетплейса (60 минут)",
    short: "Разбор архитектуры, схемы БД и безопасности на практике.",
    description:
      "Индивидуальная консультация с senior-разработчиком: разбираем архитектуру вашего проекта, схему базы данных, модель платежей, безопасность и модерацию контента. Перед созвоном вы присылаете вопросы, после — получаете краткий план доработок. Срок выполнения услуги: до 3 дней после оплаты, запись на созвон по согласованию.",
    priceCents: 150000,
    deliveryType: "manual",
    images: ["https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=800"],
    attributes: { Длительность: "60 минут", Формат: "Видеозвонок", Срок: "до 3 дней" },
  },
  {
    slugKey: "pixel-icons",
    seller: "seller",
    categorySlug: "design-services",
    title: "Набор неоновых иконок 512 шт. (SVG + PNG)",
    short: "Единый стиль, исходники SVG, ретина PNG.",
    description:
      "Набор из 512 векторных иконок в едином неоновом стиле: интерфейс, финансы, коммуникации, медиа, разработка. Поставляются исходные SVG и экспортированные PNG в 2 разрешениях. Подходят для веб-приложений и Telegram Mini Apps. Лицензия позволяет использование в коммерческих проектах без атрибуции.",
    priceCents: 89000,
    oldPriceCents: 129000,
    deliveryType: "file",
    images: ["https://images.unsplash.com/photo-1561070791-2526d30994b5?w=800"],
    attributes: { Формат: "SVG, PNG", Количество: "512", Лицензия: "Коммерческая" },
  },
  {
    slugKey: "notion-os",
    seller: "seller",
    categorySlug: "productivity",
    title: "Шаблон личной системы управления задачами (Notion)",
    short: "Проекты, цели, привычки и рефералы в одном шаблоне.",
    description:
      "Готовый шаблон Notion для управления личными задачами: базы проектов, weekly-review, трекер привычек, финансовая сводка и страница для реферальных контактов. Включает инструкцию по настройке на 12 страниц. Выдача автоматическая: после оплаты вы получите ссылку на дублирование шаблона.",
    priceCents: 45000,
    deliveryType: "auto",
    images: ["https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?w=800"],
    attributes: { Платформа: "Notion", Страниц: "12", Язык: "RU" },
    deliveryItems: ["Ссылка для дублирования шаблона: https://example.com/notion-template (демонстрационный контент)"],
  },
  {
    slugKey: "code-review",
    seller: "admin",
    categorySlug: "dev-services",
    title: "Code review фронтенд-проекта с отчётом",
    short: "Проверка типизации, безопасности и производительности.",
    description:
      "Проводим ревью кода фронтенд-проекта: типизация, обработка ошибок, защита от XSS/IDOR, производительность рендера, доступность. Результат — отчёт до 15 страниц с приоритизированными задачами и примерами исправлений. Срок: до 5 рабочих дней. Требуется доступ к репозиторию с ограниченными правами read-only.",
    priceCents: 320000,
    deliveryType: "service",
    images: ["https://images.unsplash.com/photo-1504384308090-c894fdcc538d?w=800"],
    attributes: { Срок: "до 5 дней", Объём: "отчёт 15 страниц" },
  },
  {
    slugKey: "sound-pack",
    seller: "seller",
    categorySlug: "audio",
    title: "Пакет неоновых звуковых эффектов (200 сэмплов, WAV)",
    short: "UI-звуки, алерты, переходы. WAV 48 кГц.",
    description:
      "Коллекция из 200 авторских звуковых эффектов для приложений и видео: интерфейсные клики, уведомления, переходы, эмбиент-подложки. Формат WAV 48 кГц / 24 бит, метаданные清理. Лицензия: коммерческое использование в неограниченном числе проектов. Выдача файлом после оплаты.",
    priceCents: 120000,
    deliveryType: "file",
    images: ["https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=800"],
    attributes: { Формат: "WAV 48kHz", Сэмплов: "200", Лицензия: "Коммерческая" },
  },
  {
    slugKey: "game-strategy-guide",
    seller: "admin",
    categorySlug: "courses",
    title: "Курс «Стратегия в тактических играх» (24 урока)",
    short: "Авторский курс с разбором партий и заданиями.",
    description:
      "Курс из 24 видеоуроков по стратегическому мышлению в тактических играх: разбор партий, упражнения, чек-листы решений, домашние задания с проверкой. Доступ к материалам предоставляется навсегда для одного пользователя. Выдача: автоматическая ссылка на учебный портал.",
    priceCents: 199000,
    oldPriceCents: 259000,
    deliveryType: "auto",
    images: ["https://images.unsplash.com/photo-1541443131876-44b03de101c5?w=800"],
    attributes: { Уроков: "24", Доступ: "Бессрочный", Язык: "RU" },
    deliveryItems: ["Код доступа к курсу: LUMO-COURSE-7741 (демонстрационный контент)"],
  },
  {
    slugKey: "subscription-music",
    seller: "admin",
    categorySlug: "music-subscriptions",
    title: "Подписка на каталог авторской музыки (1 месяц)",
    short: "Лицензионный доступ к фоновой музыке для контента.",
    description:
      "Месячная подписка на библиотеку авторской фоновой музыки для видео и подкастов с лицензией на использование в контенте. Ключ активации высылается автоматически, срок действия — 30 дней с момента активации. Варианты: 1, 3 или 12 месяцев.",
    priceCents: 69000,
    deliveryType: "code",
    images: ["https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=800"],
    attributes: { Срок: "30 дней", Лицензия: "Контент-использование" },
    variants: [
      { name: "1 месяц", priceCents: 69000, stock: 25 },
      { name: "3 месяца", priceCents: 179000, stock: 15 },
      { name: "12 месяцев", priceCents: 599000, stock: 10 },
    ],
    deliveryItems: ["Ключ: LUMO-MUSIC-0001 (демонстрационный контент)", "Ключ: LUMO-MUSIC-0002 (демонстрационный контент)"],
  },
];

async function main() {
  console.log("Seeding LumoGo…");
  await setSetting("platform", {
    commissionPercent: 10,
    minOrderCents: 0,
    maxFileMb: 10,
    registration: "open",
    currency: "RUB",
    aiModerationEnabled: true,
    referralRewardPoints: 50,
    promoEnabled: true,
    announcement: { enabled: true, text: "LumoGo работает в тестовом режиме: платежи и выплаты имитируются." },
    maintenance: false,
  });

  const userIds: Record<string, number> = {};
  for (const seed of seedUsers) {
    const [existing] = await db.select().from(users).where(eq(users.telegramId, seed.telegramId)).limit(1);
    let userId = existing?.id;
    if (!userId) {
      const [created] = await db
        .insert(users)
        .values({
          telegramId: seed.telegramId,
          username: seed.username,
          firstName: seed.firstName,
          languageCode: "ru",
          referralCode: `LG${seed.key.toUpperCase().slice(0, 6)}`,
          testBalancePoints: 1000,
        })
        .returning();
      userId = created.id;
    }
    await db.insert(userRoles).values(seed.roles.map((role) => ({ userId, role }))).onConflictDoNothing();
    userIds[seed.key] = userId;

    if (seed.seller) {
      const [existingSeller] = await db.select().from(sellerProfiles).where(eq(sellerProfiles.userId, userId)).limit(1);
      if (!existingSeller) {
        await db.insert(sellerProfiles).values({
          userId,
          displayName: seed.seller.displayName,
          slug: seed.seller.slug,
          about: seed.seller.about,
          status: "approved",
          commissionOverride: seed.seller.commission ? seed.seller.commission.toFixed(2) : null,
          logoUrl: "https://images.unsplash.com/photo-1620121692029-d088224ddc74?w=200",
          bannerUrl: "https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=1200",
        });
      }
    }
  }

  const categoryIds: Record<string, number> = {};
  for (const [index, category] of categories.entries()) {
    const [existing] = await db.select().from(productCategories).where(eq(productCategories.slug, category.slug)).limit(1);
    let parentId = existing?.id;
    if (!parentId) {
      const [created] = await db
        .insert(productCategories)
        .values({ slug: category.slug, nameRu: category.nameRu, nameEn: category.nameEn, icon: category.icon, sortOrder: index })
        .returning();
      parentId = created.id;
    }
    categoryIds[category.slug] = parentId;
    for (const [childIndex, child] of (category.children ?? []).entries()) {
      const [existingChild] = await db.select().from(productCategories).where(eq(productCategories.slug, child.slug)).limit(1);
      if (!existingChild) {
        const [childRow] = await db
          .insert(productCategories)
          .values({ slug: child.slug, nameRu: child.nameRu, nameEn: child.nameEn, parentId, sortOrder: childIndex })
          .returning();
        categoryIds[child.slug] = childRow.id;
      } else {
        categoryIds[child.slug] = existingChild.id;
      }
    }
  }

  const sellers = await db.select().from(sellerProfiles);
  const sellerIdByKey: Record<string, number> = {};
  for (const seller of sellers) {
    const key = seller.userId === userIds.admin ? "admin" : seller.userId === userIds.seller ? "seller" : "seller";
    sellerIdByKey[key] = seller.id;
  }

  for (const seed of seedProducts) {
    const [existing] = await db.select().from(products).where(eq(products.title, seed.title)).limit(1);
    if (existing) continue;
    const stock = seed.variants ? seed.variants.reduce((sum, v) => sum + v.stock, 0) : 25;
    const [created] = await db
      .insert(products)
      .values({
        sellerId: sellerIdByKey[seed.seller],
        categoryId: categoryIds[seed.categorySlug],
        title: seed.title,
        shortDescription: seed.short,
        description: seed.description,
        attributes: seed.attributes,
        deliveryType: seed.deliveryType,
        priceCents: seed.priceCents,
        oldPriceCents: seed.oldPriceCents,
        stock,
        status: "approved",
        isPromoted: Boolean(seed.promoted),
        salesCount: Math.floor(Math.random() * 40) + 3,
        publishedAt: new Date(),
      })
      .returning();
    await db.insert(productImages).values(seed.images.map((url, index) => ({ productId: created.id, url, sortOrder: index })));
    if (seed.variants) {
      await db.insert(productVariants).values(
        seed.variants.map((v) => ({
          productId: created.id,
          name: v.name,
          priceCents: v.priceCents,
          stock: v.stock,
          oldPriceCents: null,
          attributes: {},
        })),
      );
    }
    if (seed.deliveryItems) {
      await db.insert(productDeliveryItems).values(
        seed.deliveryItems.map((content) => ({
          productId: created.id,
          kind: seed.deliveryType === "file" ? ("file" as const) : ("code" as const),
          content,
        })),
      );
    }
    // Demonstration AI moderation run for seeded catalogue.
    try {
      await runModeration(created.id, "publish", userIds.admin);
    } catch (error) {
      console.warn(`AI moderation skipped for product ${created.id}:`, error instanceof Error ? error.message : error);
    }
  }

  const banners = await db.select().from(homeBanners).limit(1);
  if (!banners.length) {
    await db.insert(homeBanners).values([
      {
        title: "LumoGo — маркетплейс цифровых товаров",
        subtitle: "Тестовый режим платежей. Только легальный цифровой контент.",
        imageUrl: "https://images.unsplash.com/photo-1518770660439-4636190af475?w=1200",
        linkUrl: "/catalog",
        sortOrder: 0,
      },
      {
        title: "Продавайте цифровые товары с AI-проверкой",
        subtitle: "LumoGo AI проверяет каждую карточку перед публикацией.",
        imageUrl: "https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=1200",
        linkUrl: "/seller",
        sortOrder: 1,
      },
    ]);
  }

  const promo = await db.select().from(promoCodes).where(eq(promoCodes.code, "LUMO10")).limit(1);
  if (!promo.length) {
    await db.insert(promoCodes).values({
      code: "LUMO10",
      discountType: "percent",
      value: 10,
      maxUses: 500,
      perUserLimit: 3,
      minOrderCents: 10000,
    });
  }

  const [{ productsCount }] = await db.select({ productsCount: sql<number>`count(*)::int` }).from(products);
  console.log(`Seed complete: ${productsCount} products.`);
  await pool.end();
}

main().catch(async (error) => {
  console.error(error);
  await pool.end();
  process.exit(1);
});
