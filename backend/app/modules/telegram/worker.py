"""Telegram bot jarayoni: `python -m app.cli telegram-bot` (production'da alohida `telegram` servisi).

Ikki ish parallel:
- long polling (`getUpdates`): foydalanuvchilar botga yozganini o'qiydi (/start, kontakt). Webhook emas — ochiq
  HTTPS manzil talab qilmaydi va lokal kompyuterda ham ishlaydi. Telegram bitta bot uchun bitta polling'ga ruxsat
  beradi: bu jarayon FAQAT BITTA nusxada ishlashi kerak.
- xabarnomalar navbati: har 3 soniyada `notifications` jadvalidan yangilarini botga jo'natadi.
"""

import asyncio
import logging
import signal

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.modules.telegram.client import TelegramClient, TelegramError, get_telegram
from app.modules.telegram.service import TelegramService

logger = logging.getLogger("rentplay.telegram")

POLL_TIMEOUT = 25  # soniya: Telegram yangi xabar bo'lmasa so'rovni shuncha ushlab turadi
OUTBOX_INTERVAL = 3


async def _poll(tg: TelegramClient) -> None:
    settings = get_settings()
    offset: int | None = None
    while True:
        try:
            updates = await tg.get_updates(offset, POLL_TIMEOUT)
        except TelegramError as e:
            logger.warning("getUpdates xatosi (%s): %s", e.status, e.description)
            await asyncio.sleep(e.retry_after or 5)
            continue
        for update_ in updates:
            # Offset — "shu id'gacha o'qidim": keyingi so'rovda Telegram ularni qayta bermaydi.
            offset = update_["update_id"] + 1
            try:
                async with SessionLocal() as db:
                    await TelegramService(db, settings, tg).handle_update(update_)
            except Exception:
                logger.exception("Telegram xabari qayta ishlanmadi (update %s)", update_.get("update_id"))


async def _outbox(tg: TelegramClient) -> None:
    settings = get_settings()
    while True:
        sent = 0
        try:
            async with SessionLocal() as db:
                sent = await TelegramService(db, settings, tg).send_pending_notifications()
        except Exception:
            logger.exception("Telegram xabarnomalar navbatida xato")
        if not sent:
            await asyncio.sleep(OUTBOX_INTERVAL)


async def run() -> None:
    tg = get_telegram()
    if tg is None:
        raise SystemExit("TELEGRAM_BOT_TOKEN va TELEGRAM_BOT_USERNAME sozlanmagan")
    await tg.delete_webhook()
    logger.warning("Telegram bot ishga tushdi: @%s", tg.username)
    task = asyncio.gather(_poll(tg), _outbox(tg))
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, task.cancel)
    try:
        await task
    except asyncio.CancelledError:
        logger.warning("Telegram bot to'xtatildi")
