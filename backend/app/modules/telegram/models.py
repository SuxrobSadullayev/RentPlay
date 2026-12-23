"""Telegram bog'lanishi: telefon raqami ↔ Telegram chat (TZ 15).

Bot telefon raqamiga o'zi yoza olmaydi — foydalanuvchi botni ochib, «Raqamni yuborish» tugmasini bosishi kerak.
O'z kontaktini shu tugma bilan yuborganda Telegram `contact.user_id == from.id` qilib beradi: raqam shu Telegram
akkauntiniki ekanini Telegram o'zi kafolatlaydi (SMS kod kabi tasdiq).

Bog'lanish TELEFON bo'yicha, foydalanuvchi id bo'yicha emas: ro'yxatdan o'tayotganda akkaunt hali yo'q, kod esa kerak.
"""

from datetime import datetime

from sqlalchemy import BigInteger, DateTime, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin


class TelegramLink(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "telegram_links"

    phone: Mapped[str] = mapped_column(String(13), unique=True)  # +998XXXXXXXXX
    # Shaxsiy chatda chat_id = Telegram foydalanuvchi id'si. Bitta Telegram akkaunt — bitta raqam.
    chat_id: Mapped[int] = mapped_column(BigInteger, unique=True)
    # Faqat shu vaqtdan KEYINGI xabarnomalar botga yuboriladi (eski "qarz"lar to'kilib kelmasin).
    linked_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
