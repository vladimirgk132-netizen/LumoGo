# LumoGo 2.0 — маркетплейс цифровых товаров (Telegram Mini App)

LumoGo — полноценный маркетплейс цифровых товаров и услуг с Telegram Mini App,
Telegram-ботом, кабинетом продавца, административной панелью, тестовыми платежами,
выдачей цифрового контента, спорами, поддержкой, реферальной системой и
интеллектуальной модерацией **LumoGo AI** на базе OpenAI.

> **Платёжная модель.** На первом этапе используются **исключительно тестовые платежи**.
> Реальные платежи, выводы и выплаты не реализованы и не эмулируются: модуль
> `payments` изолирован за интерфейсом `PaymentProvider`, а все денежные операции
> отражаются в журнале `ledger_entries` как тестовые события.

---

## 1. Стек (и адаптация под окружение)

| Слой | Реализация |
|---|---|
| Frontend | React 19 + TypeScript, Next.js App Router, Tailwind CSS 4 (дизайн-система Neon Dark) |
| Backend | TypeScript-сервисы Next.js Route Handlers — REST `/api/v1/*` (единый формат ошибок, пагинация, RBAC) |
| БД | PostgreSQL + Drizzle ORM (`src/db/schema.ts`, 40+ таблиц) |
| Авторизация | Telegram `initData` (HMAC-SHA256) + подписанная сессия в cookie + e-mail вход |
| AI-модерация | OpenAI Moderation API + Chat Completions со строгой JSON-схемой (`src/server/ai/*`) |
| Telegram-бот | отдельный модуль `bot/` (aiogram 3, Python) + серверная отправка уведомлений (`src/server/telegram.ts`) |
| Тесты | Vitest (`tests/`) |

### Почему backend на Next.js

Инфраструктура этого окружения запускает единый Node-процесс Next.js
(`npm run build` → `next start`, healthcheck `/api/health`) и не обслуживает
Python-процесс. Поэтому серверная часть реализована на TypeScript как набор
модульных сервисов (`src/server/*`), а бизнес-логика — в тех же слоях, которые
заданы ТЗ: `core/config`, `security`, `payments`, `ai`, `notifications`,
`moderation`, `repositories` (Drizzle-запросы), `api` (контроллеры).
Python-бот остаётся отдельным модулем и может запускаться независимо.

---

## 2. Структура проекта

```
src/
  app/                      — страницы Mini App + REST API
    api/
      v1/
        auth/               — Telegram / e-mail / demo вход, текущий пользователь
        home/               — главная страница (баннеры, подборки, блоки)
        categories/         — дерево категорий (+ админ CRUD)
        products/           — каталог, поиск, фильтры, CRUD, публикация
        products/[id]/      — карточка, избранное, жалоба, повторная AI-проверка
        cart/               — корзина
        favorites/          — избранное
        orders/             — заказы, checkout, действия покупателя
        orders/[id]/        — детали заказа, выдача, спор, подтверждение
        payments/           — тестовые платежи (create/confirm/cancel)
        reviews/            — отзывы, ответы продавца, жалобы на отзывы
        sellers/[id]/       — публичный магазин
        seller/             — кабинет продавца (resource-роутер)
        notifications/      — центр уведомлений
        support/            — обращения поддержки
        promo/              — серверная валидация промокодов
        referrals/          — реферальная статистика
        files/[token]/      — защищённая выдача файлов
        admin/              — админ-роутер (17 разделов)
        health/             — healthcheck
  server/                   — бизнес-логика (модульные сервисы)
    config.ts               — конфигурация из env
    session.ts telegram.ts  — безопасность и Telegram
    http.ts                 — единый формат ошибок, RBAC, rate limiting
    settings.ts             — настройки платформы (комиссия и т.д.)
    pricing.ts orders.ts payments.ts files.ts
    products.ts             — каталог/CRUD/аналитика продавца
    notifications.ts audit.ts
    ai/                     — LumoGo AI: client.ts, prompts.ts, analyzer.ts, service.ts
  db/                       — Drizzle схема, клиент, seed
  components/               — UI-кит, провайдеры, AppShell, карточки товара
  lib/i18n.ts               — локализация RU/EN
bot/                        — Telegram-бот (aiogram 3, отдельный запуск)
tests/                      — Vitest тесты
scripts/backup.sh           — резервное копирование БД + метаданных
```

---

## 3. Запуск

```bash
cp .env.example .env          # заполнить секреты
npm install
npx drizzle-kit push          # применить схему БД
npx tsx src/db/seed.ts        # демо-данные: категории, продавцы, товары, промокод LUMO10
npm run build && npm start    # production
npm run dev                   # разработка
npx vitest run                # тесты
```

### Telegram Mini App
1. Создайте бота у @BotFather, включите Menu Button → Web App на `https://<домен>/`.
2. Заполните `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `APP_URL`.
3. Откройте Mini App — frontend автоматически вызывает `window.Telegram.WebApp`,
   сервер проверяет `initData` (подпись HMAC-SHA256, TTL 24 ч) и создаёт сессию.
4. Без токена бота (песочница) доступен демо-вход `ALLOW_DEV_LOGIN=1`
   (кнопки buyer / seller / moderator / admin в окне входа).

### Telegram-бот
```bash
pip install -r bot/requirements.txt
python bot/main.py            # long polling
TELEGRAM_WEBHOOK_URL=https://<домен>/api/v1/bot python bot/main.py   # webhook
```
Команды: `/start`, `/help`, `/profile`, `/orders`, `/support` + кнопки
открытия Mini App. Уведомления бота синхронизированы с внутренним центром
уведомлений: `notify()` пишет в `notifications` и дублирует в Telegram.

---

## 4. Ключевые сценарии (все сквозные)

1. **Покупка.** Каталог → карточка → корзина → промокод → checkout (`idempotencyKey`)
   → тестовая оплата → авторезерв единицы из `product_delivery_items` → выдача
   контента/защищённой ссылки → подтверждение покупателем → отзыв.
2. **Ручная выдача.** Продавец видит заказ в `/seller/orders`, передаёт контент или
   ссылку на файл → покупатель подтверждает.
3. **Файловая выдача.** Файл выдаётся через подписанный short-lived токен
   `/api/v1/files/[token]` + проверка владельца заказа. Постоянных публичных ссылок нет.
4. **Спор.** Покупатель открывает спор с причиной/доказательствами → переписка →
   решение модератора (в пользу покупателя/продавца, запрос данных, повторная выдача,
   отмена, тестовый возврат) → запись в `order_events` + `audit_logs`.
5. **Модерация LumoGo AI.** Публикация товара → `status=pending` → job AI →
   Moderation API + структурированный анализ → Decision Engine →
   `approved | needs_edit | needs_review | rejected` → уведомление продавца →
   апелляция/повторная проверка из кабинета продавца → ручные решения в `/admin/ai`.

---

## 5. Безопасность

- Подпись `initData` проверяется на сервере (секрет = `HMAC_SHA256("WebAppData", token)`), TTL 24 ч.
- Сессия — подписанный HMAC токен в `HttpOnly` cookie; клиентские данные не доверяются.
- RBAC на каждом защищённом endpoint (`requireUser`, `requireRole`).
- Проверка владения ресурсом (заказ/товар/промокод/магазин) → защита от IDOR.
- Drizzle/SQL-параметры → защита от SQL-инъекций.
- Rate limiting на вход, создание товаров и AI-проверки.
- Контент продавца считается **недоверенным**: системный промпт LumoGo AI
  изолирует инструкции, строгая JSON-схема запрещает свободный вывод.
- Финансовая история (`ledger_entries`) и аудит (`audit_logs`) только добавляются;
  аудит-записи связаны хеш-цепочкой (`verifyAuditChain`).

---

## 6. Резервное копирование

```bash
./scripts/backup.sh /mnt/backups   # pg_dump + settings.json + uploads метаданные, 7 копий
```
Копии проверяются на целостность (`gzip -t`) и хранятся с временной меткой;
инструкция восстановления — в комментарии скрипта.

---

## 7. Документация API

Next.js не генерирует OpenAPI автоматически, поэтому контракт зафиксирован
единым конвертом ответов и описан в `docs/API.md`:

```json
{ "ok": true, "data": { } }
{ "ok": false, "error": { "code": "forbidden", "message": "…" } }
```

Пагинация: `?page=1&limit=20` → `{ items, total, page, limit, pages }`.

---

## 8. Ограничения текущего этапа

- Платежи, возвраты и рекламные списания — только тестовые.
- Выплаты продавцам не подключены (нужен легальный платёжный провайдер).
- Файлы передаются по HTTPS-ссылкам, интеграция S3预留 как `storage` слой.
- WebSocket/Redis не требуются при текущей нагрузке (≤100 одновременных пользователей);
  пагинация, индексы и кэш настроек уже реализованы.
