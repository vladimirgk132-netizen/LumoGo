"""
LumoGo Telegram bot (aiogram 3).

Запускается как отдельный процесс от Mini App:
    python bot/main.py                # long polling
    TELEGRAM_WEBHOOK_URL=... python bot/main.py
"""

import asyncio
import logging
import os

from aiogram import Bot, Dispatcher
from aiogram.filters import CommandObject, CommandStart
from aiogram.types import (
    InlineKeyboardButton,
    InlineKeyboardMarkup,
    Message,
    WebAppInfo,
)

BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")
WEBAPP_URL = os.getenv("WEBAPP_URL", "https://lumogo.vercel.app").rstrip("/")
WEBHOOK_URL = os.getenv("TELEGRAM_WEBHOOK_URL", "")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("lumogo.bot")


def build_dispatcher() -> Dispatcher:
    dp = Dispatcher()

    @dp.message(CommandStart())
    async def start(message: Message, command: CommandObject) -> None:
        deep_link = f"{WEBAPP_URL}/?ref={command.args}" if command.args else WEBAPP_URL
        await message.answer(
            "✨ <b>LumoGo</b> — цифровой маркетплейс\n\n"
            "Находите цифровые товары и услуги, сохраняйте избранное "
            "и следите за заказами в одном месте.\n\n"
            "<i>Выберите раздел ниже, чтобы начать.</i>",
            reply_markup=InlineKeyboardMarkup(
                inline_keyboard=[
                    [
                        InlineKeyboardButton(
                            text="🚀 Открыть маркетплейс",
                            web_app=WebAppInfo(url=deep_link),
                        )
                    ],
                    [
                        InlineKeyboardButton(
                            text="🛍 Каталог",
                            url=f"{WEBAPP_URL}/catalog",
                        ),
                        InlineKeyboardButton(
                            text="👤 Профиль",
                            url=f"{WEBAPP_URL}/profile",
                        ),
                    ],
                    [
                        InlineKeyboardButton(
                            text="📦 Заказы",
                            url=f"{WEBAPP_URL}/orders",
                        ),
                        InlineKeyboardButton(
                            text="🎧 Поддержка",
                            url=f"{WEBAPP_URL}/support",
                        ),
                    ],
                ]
            ),
        )

    return dp


async def main() -> None:
    if not BOT_TOKEN:
        raise RuntimeError("TELEGRAM_BOT_TOKEN is not configured")

    bot = Bot(BOT_TOKEN)
    dp = build_dispatcher()

    try:
        if WEBHOOK_URL:
            await bot.set_webhook(WEBHOOK_URL)
            logger.info("Webhook configured")
            await asyncio.Event().wait()
        else:
            await bot.delete_webhook(drop_pending_updates=True)
            logger.info("Starting LumoGo bot polling")
            await dp.start_polling(bot)
    finally:
        await bot.session.close()


if __name__ == "__main__":
    asyncio.run(main())
