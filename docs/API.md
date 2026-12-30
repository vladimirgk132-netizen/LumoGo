# LumoGo REST API (v1)

Base URL: `/api/v1`. Все ответы:

```json
{ "ok": true, "data": { "…": "…" } }
{ "ok": false, "error": { "code": "forbidden", "message": "Недостаточно прав" } }
```

Коды ошибок: 400 invalid_json / invalid_payload, 401 unauthorized, 403 forbidden,
404 not_found, 409 invalid_status / out_of_stock / dispute_open, 429 rate_limited.

## Auth

| Метод | Путь | Описание |
|---|---|---|
| GET | `/auth` | текущий пользователь + роли + статус магазина |
| POST | `/auth` | `{action:"telegram", initData, startParam}` / `{action:"email", email, password, name}` / `{action:"dev", role}` / `{action:"logout"}` |
| PUT | `/auth?code=` | фиксация реферального перехода |

## Каталог

| Метод | Путь | Описание |
|---|---|---|
| GET | `/home?viewed=1,2` | баннеры, категории, подборки, популярное/новинки/скидки, топ-продавцы |
| GET | `/categories` | дерево категорий + плоский список |
| GET | `/products` | `q, categoryId, minPrice, maxPrice, deliveryType, minSellerRating, inStock, discounted, sort, page, limit` |
| GET | `/products/{id}` | карточка: изображения, варианты, продавец, отзывы |
| POST | `/products` | создание (продавец) → `status=draft` |
| PATCH | `/products` | обновление товара (только владелец) |
| DELETE | `/products?id=` | мягкое удаление (история заказов сохраняется) |
| POST | `/products/{id}` | `{action:"publish"|"favorite"|"report"}` |
| PATCH | `/products/{id}` | `{action:"retry_ai"}` — повторная проверка LumoGo AI |

## Корзина / заказы / платежи

| Метод | Путь | Описание |
|---|---|---|
| GET/POST/PATCH/DELETE | `/cart` | корзина, изменение количества |
| POST | `/promo` | серверная проверка промокода на текущую корзину |
| GET | `/orders` | заказы пользователя |
| POST | `/orders` | checkout `{promoCode?, idempotencyKey, deliveryInfo?}` |
| GET | `/orders/{id}` | детали: товары, выдача, события, платежи, спор |
| POST | `/orders/{id}` | `{action:"confirm"|"cancel"|"dispute"|"dispute_message"}` |
| PATCH | `/orders/{id}` | admin: `{action:"refund"|"complete"}` |
| GET | `/payments` | история транзакций (или `?orderId=`) |
| POST | `/payments` | `{action:"create"|"confirm"|"cancel", orderId?, transactionId?}` |
| GET | `/files/{token}` | защищённая выдача файла (подпись + владелец заказа) |

## Продавец (`/seller?resource=`)

`overview`, `products`, `orders`, `reviews`, `promo`, `settings`, `ai`.
POST: `resource=promo` (создание промокода), `resource=orders` (доставка),
`resource=reviews` (ответ), `resource=settings`. PATCH `resource=orders` —
подтверждение выполнения. DELETE `resource=promo&id=`.

## Админ (`/admin?resource=`, RBAC: admin/moderator)

`stats`, `users`, `sellers`, `products`, `orders`, `disputes`, `reviews`,
`reports`, `moderation`, `support`, `promo`, `ads` (+ banners, collections),
`settings`, `ledger`, `audit`, `ai`.

POST — создание категорий/баннеров/подборок/рекламы/промокодов.
PATCH — действия модерации: block/unblock/set_roles, approve/reject/hide,
resolve_buyer/resolve_seller/more_info/redelivery/refund, ai: approve/reject/retry/comment.
DELETE — удаление промо/рекламы/баннеров/категорий.

## Прочее

`GET /notifications`, `PATCH /notifications` (отметка прочитанным),
`GET/POST/PATCH /support`, `POST /reviews` + `PATCH /reviews` (ответ/жалоба),
`GET /sellers/{id}` (публичный магазин), `GET /referrals`, `GET /api/health`.
