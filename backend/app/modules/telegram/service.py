"""Telegram bot: raqamni ulash, tasdiqlash kodlari va xabarnomalar (TZ 15).

Oqim:
1. Foydalanuvchi botni ochadi (/start) → bot «📱 Raqamni yuborish» tugmasini ko'rsatadi.
2. Tugma bosilganda Telegram foydalanuvchining O'Z kontaktini yuboradi (`contact.user_id == from.id`) — raqam shu
   odamniki ekanini Telegram kafolatlaydi. Boshqa birovning kontaktini (forward) qabul qilmaymiz.
3. Raqam ↔ chat bog'lanadi (`telegram_links`). Saytda shu raqamga kod so'ralgan bo'lsa — darhol yangi kod yuboriladi.
4. Keyin: tasdiqlash kodlari (`deliver_otp`) va bron xabarnomalari (`send_pending_notifications`) shu chatga keladi.

Bot faqat shaxsiy chatda ishlaydi; guruhlardagi xabarlar e'tiborsiz qoldiriladi.
"""

import logging
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from html import escape

from sqlalchemy import delete, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.phone import normalize_uz_phone
from app.modules.auth.models import OtpCode
from app.modules.auth.otp import issue_otp
from app.modules.notifications.models import Notification
from app.modules.telegram.client import TelegramClient, TelegramError
from app.modules.telegram.models import TelegramLink
from app.modules.users.models import User

logger = logging.getLogger("rentplay.telegram")

CONTACT_BUTTON = "📱 Raqamni yuborish"
CONTACT_KEYBOARD = {
    "keyboard": [[{"text": CONTACT_BUTTON, "request_contact": True}]],
    "resize_keyboard": True,
    "one_time_keyboard": True,
}
REMOVE_KEYBOARD = {"remove_keyboard": True}

WELCOME = (
    "Assalomu alaykum! Bu — RentPlay boti 🎮\n\n"
    "Tasdiqlash kodlari va bron xabarnomalari shu yerga keladi. Boshlash uchun pastdagi "
    f"«{CONTACT_BUTTON}» tugmasini bosing (saytda kiritgan raqamingiz bilan bir xil bo'lsin)."
)
NOT_OWN_CONTACT = f"Faqat o'zingizning raqamingizni pastdagi «{CONTACT_BUTTON}» tugmasi orqali yuboring."
NOT_UZ_PHONE = "Hozircha faqat O'zbekiston raqamlari (+998) qo'llab-quvvatlanadi."
LINKED = "✅ {phone} raqami ulandi. Endi tasdiqlash kodlari va bron xabarnomalari shu yerga keladi."
ALREADY_LINKED = "Raqamingiz ulangan ✅ Kodlar va xabarnomalar shu yerga keladi.\nSayt: {url}"
OTP_TEXT = (
    "🔐 RentPlay tasdiqlash kodi: <code>{code}</code>\n"
    "Kod {minutes} daqiqa amal qiladi. Uni hech kimga bermang — RentPlay xodimlari ham so'ramaydi."
)

NOTIFY_WINDOW = timedelta(hours=24)  # bundan eski xabarnoma Telegram'ga yuborilmaydi (bot uzoq to'xtab qolsa ham)


def bot_url(tg: TelegramClient) -> str:
    return f"https://t.me/{tg.username}"


@dataclass
class LinkStatus:
    available: bool
    linked: bool
    bot_url: str | None


async def link_status(db: AsyncSession, tg: TelegramClient | None, phone: str) -> LinkStatus:
    if tg is None:
        return LinkStatus(available=False, linked=False, bot_url=None)
    linked = await db.scalar(select(TelegramLink.id).where(TelegramLink.phone == phone)) is not None
    return LinkStatus(available=True, linked=linked, bot_url=bot_url(tg))


async def unlink(db: AsyncSession, phone: str) -> None:
    await db.execute(delete(TelegramLink).where(TelegramLink.phone == phone))
    await db.commit()


class TelegramService:
    def __init__(self, db: AsyncSession, settings: Settings, tg: TelegramClient):
        self.db = db
        self.settings = settings
        self.tg = tg

    # ------------------------------------------------------------ bot xabarlari

    async def handle_update(self, update_: dict) -> None:
        message = update_.get("message")
        if not message or (message.get("chat") or {}).get("type") != "private":
            return
        chat_id: int = message["chat"]["id"]
        sender_id = (message.get("from") or {}).get("id")

        if contact := message.get("contact"):
            await self._on_contact(chat_id, sender_id, contact)
            return
        linked = await self.db.scalar(select(TelegramLink.id).where(TelegramLink.chat_id == chat_id)) is not None
        if linked:
            await self.tg.send_message(chat_id, ALREADY_LINKED.format(url=escape(self.settings.frontend_url)))
        else:
            await self.tg.send_message(chat_id, WELCOME, CONTACT_KEYBOARD)

    async def _on_contact(self, chat_id: int, sender_id: int | None, contact: dict) -> None:
        # Forward qilingan yoki qo'lda yozilgan kontaktda user_id boshqa (yoki yo'q) bo'ladi.
        if sender_id is None or contact.get("user_id") != sender_id:
            await self.tg.send_message(chat_id, NOT_OWN_CONTACT, CONTACT_KEYBOARD)
            return
        try:
            phone = normalize_uz_phone(str(contact.get("phone_number", "")))
        except ValueError:
            await self.tg.send_message(chat_id, NOT_UZ_PHONE, REMOVE_KEYBOARD)
            return

        now = datetime.now(UTC)
        # Raqam boshqa Telegram'ga o'tgan bo'lsa yoki shu Telegram boshqa raqam yuborsa — eski bog'lanish o'chadi.
        await self.db.execute(delete(TelegramLink).where(or_(TelegramLink.phone == phone, TelegramLink.chat_id == chat_id)))
        self.db.add(TelegramLink(phone=phone, chat_id=chat_id, linked_at=now))

        # Saytda kod so'ralgan-u, raqam hali ulanmagan edi — kod bazada faqat hash, shuning uchun yangisi yaratiladi.
        pending = await self.db.scalar(
            select(OtpCode)
            .where(OtpCode.phone == phone, OtpCode.consumed_at.is_(None), OtpCode.expires_at > now)
            .order_by(OtpCode.created_at.desc())
            .limit(1)
        )
        code = await issue_otp(self.db, self.settings, phone, pending.purpose) if pending else None
        await self.db.commit()

        await self.tg.send_message(chat_id, LINKED.format(phone=phone), REMOVE_KEYBOARD)
        if code:
            await self.tg.send_message(chat_id, self._otp_text(code))

    # ------------------------------------------------------------ tasdiqlash kodi

    def _otp_text(self, code: str) -> str:
        return OTP_TEXT.format(code=code, minutes=self.settings.otp_ttl_minutes)

    async def deliver_otp(self, phone: str, code: str) -> bool:
        """Raqam ulangan bo'lsa — kodni botga yuboradi (True). Ulanmagan yoki bot bloklangan — False.

        Tarmoq/Telegram xatosi `TelegramError` bo'lib chiqadi: chaqiruvchi SMS'ga o'tadi yoki 503 qaytaradi.
        """
        chat_id = await self.db.scalar(select(TelegramLink.chat_id).where(TelegramLink.phone == phone))
        if chat_id is None:
            return False
        try:
            await self.tg.send_message(chat_id, self._otp_text(code))
        except TelegramError as e:
            if not e.blocked:
                raise
            await self._forget_chats({chat_id})
            await self.db.commit()
            return False
        return True

    # ------------------------------------------------------------ xabarnomalar (outbox)

    async def send_pending_notifications(self, limit: int = 50) -> int:
        """Ulangan foydalanuvchilarning hali yuborilmagan xabarnomalarini botga jo'natadi. Nechta ketganini qaytaradi.

        Avval qatorlar "olinadi" (telegram_sent_at = hozir, FOR UPDATE SKIP LOCKED) va commit qilinadi — ikkinchi worker
        yoki qayta ishga tushish bir xabarni ikki marta yubormaydi. Vaqtinchalik xato bo'lsa — yana navbatga qaytadi.
        """
        now = datetime.now(UTC)
        rows = (
            await self.db.execute(
                select(Notification.id, Notification.title, Notification.body, Notification.booking_id,
                       TelegramLink.chat_id)
                .join(User, User.id == Notification.user_id)
                .join(TelegramLink, TelegramLink.phone == User.phone)
                .where(
                    Notification.telegram_sent_at.is_(None),
                    Notification.created_at > now - NOTIFY_WINDOW,
                    # Ulanishdan oldingi xabarnomalar yuborilmaydi — bot birinchi kuni o'nlab eski xabar tashlamasin.
                    Notification.created_at >= TelegramLink.linked_at,
                )
                .order_by(Notification.created_at)
                .limit(limit)
                .with_for_update(of=Notification, skip_locked=True)
            )
        ).all()
        if not rows:
            return 0
        await self.db.execute(
            update(Notification).where(Notification.id.in_([r.id for r in rows])).values(telegram_sent_at=now)
        )
        await self.db.commit()

        sent, retry, blocked = 0, [], set()
        for row in rows:
            if row.chat_id in blocked:
                continue
            text, markup = self._notification_message(row.title, row.body, row.booking_id)
            try:
                await self.tg.send_message(row.chat_id, text, markup)
                sent += 1
            except TelegramError as e:
                if e.blocked:
                    blocked.add(row.chat_id)
                else:
                    logger.warning("Telegram xabarnomasi yuborilmadi (%s), keyinroq qayta urinamiz", e.status)
                    retry.append(row.id)
        if retry:
            await self.db.execute(update(Notification).where(Notification.id.in_(retry)).values(telegram_sent_at=None))
        if blocked:
            await self._forget_chats(blocked)
        if retry or blocked:
            await self.db.commit()
        return sent

    def _notification_message(self, title: str, body: str, booking_id: object) -> tuple[str, dict | None]:
        path = f"/uz/bookings/{booking_id}" if booking_id else "/uz/notifications"
        url = self.settings.frontend_url.rstrip("/") + path
        text = f"<b>{escape(title)}</b>\n{escape(body)}"
        # Telegram tugmadagi havolada localhost'ni qabul qilmaydi — development'da havola matn bo'lib qo'shiladi.
        if url.startswith("https://"):
            return text, {"inline_keyboard": [[{"text": "Ochish", "url": url}]]}
        return f"{text}\n\n{escape(url)}", None

    async def _forget_chats(self, chat_ids: set[int]) -> None:
        """Foydalanuvchi botni bloklagan: bog'lanish o'chadi, keyingi kod uchun botni qayta ochishi kerak bo'ladi."""
        await self.db.execute(delete(TelegramLink).where(TelegramLink.chat_id.in_(chat_ids)))
