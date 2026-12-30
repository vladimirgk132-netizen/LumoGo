"""
LumoGo Telegram bot (aiogram 3).

Запускается как отдельный процесс от Mini App:
    python bot/main.py                # long polling
    TELEGRAM_WEBHOOK_URL=... python bot/main.py

Функции: открытие Mini App, уведомления, ссылки на профиль/заказы/кабинет
продавца/поддержку. Уведомления платформы пишутся в таблицу `notifications`
и синхронизируются с ботом (notify() в src/server/notifications.ts).
"""

from __future__ import annotations

import asyncio
import logging
import os

from aiogram import Bot, Dispatcher, F
from aiogram.client.default import DefaultBotProperties
from aiogram.filters import CommandObject, CommandStart
from aiogram.types import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    Message,
    WebAppInfo,
)

BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "")
WEBAPP_URL = os.environ.get("APP_URL", "https://lumogoda.vercel.app")
WEBHOOK_URL = os.environ.get("TELEGRAM_WEBHOOK_URL", "")
WEBHOOK_SECRET = os.environ.get("TELEGRAM_WEBHOOK_SECRET", "")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("lumogo-bot")


def main_keyboard() -> InlineKeyboardMarkup:
    """Клавиатура со ссылками на разделы Mini App."""
    return InlineKeyboardMarkup(
        inline_keyboard=[
            [InlineKeyboardButton(text="🚀 Открыть LumoGo", web_app=WebAppInfo(url=WEBAPP_URL))],
            [
                InlineKeyboardButton(text="👤 Профиль", url=f"{WEBAPP_URL}/profile"),
                InlineKeyboardButton(text="📦 Заказы", url=f"{WEBAPP_URL}/orders"),
            ],
            [
                InlineKeyboardButton(text="🏬 Кабинет продавца", url=f"{WEBAPP_URL}/seller"),
                InlineKeyboardButton(text="🎧 Поддержка", url=f"{WEBAPP_URL}/support"),
            ],
        ]
    )


HELP_TEXT = (
    "<b>LumoGo</b> — маркетплейс цифровых товаров и услуг.\n\n"
    "Команды:\n"
    "/start — открыть приложение\n"
    "/help — справка\n"
    "/profile — профиль\n"
    "/orders — мои заказы\n"
    "/support — поддержка\n\n"
    "Платежи работают в тестовом режиме. Разрешены только легальные цифровые товары."
)


def build_bot() -> Bot:
    if not BOT_TOKEN:
        raise SystemExit("TELEGRAM_BOT_TOKEN is required")
    return Bot(token=BOT_TOKEN, default=DefaultBotProperties(parse_mode="HTML"))


def build_dispatcher() -> Dispatcher:
    dp = Dispatcher()

    @dp.message(CommandStart())
    async def start(message: Message, command: CommandObject) -> None:
        deep_link = f"{WEBAPP_URL}/?ref={command.args}" if command.args else WEBAPP_URL
        await message.answer(
            "Добро пожаловать в <b>LumoGo</b>!",
            reply_markup=InlineKeyboardMarkup(
                inline_keyboard=[
                    [InlineKeyboardButton(text="🚀 Открыть LumoGo", web_app=WebAppInfo(url=deep_link))],
                    [InlineKeyboardButton(text="🎧 Поддержка", url=f"{WEBAPP_URL}/support")],
                ]
            ),
        )

    @dp.message(F.text == "/help")
    async def help_command(message: Message) -> None:
        await message.answer(HELP_TEXT, reply_markup=main_keyboard())

    @dp.message(F.text == "/profile")
    async def profile(message: Message) -> None:
        await message.answer("👤 Ваш профиль:", reply_markup=main_keyboard())

    @dp.message(F.text == "/orders")
    async def orders(message: Message) -> None:
        await message.answer("📦 Ваши заказы:", reply_markup=main_keyboard())

    @dp.message(F.text == "/support")
    async def support(message: Message) -> None:
        await message.answer("🎧 Поддержка LumoGo:", reply_markup=main_keyboard())

    return dp


async def run_polling(bot: Bot, dp: Dispatcher) -> None:
    await bot.delete_webhook(drop_pending_updates=True)
    logger.info("LumoGo bot started (polling)")
    await dp.start_polling(bot)


async def run_webhook(bot: Bot, dp: Dispatcher) -> None:
    await bot.set_webhook(WEBHOOK_URL, secret_token=WEBHOOK_SECRET or None)
    logger.info("LumoGo bot started (webhook: %s)", WEBHOOK_URL)
    await dp.start_polling(bot)  # локальная обработка обновлений из очереди


def main() -> None:
    bot = build_bot()
    dp = build_dispatcher()
    asyncio.run(run_webhook(bot, dp) if WEBHOOK_URL else run_polling(bot, dp))


if __name__ == "__main__":
    main()
