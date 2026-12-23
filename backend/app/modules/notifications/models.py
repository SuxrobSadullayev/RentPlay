"""Sayt ichidagi bildirishnomalar (TZ 15).

Bu jadval bir vaqtning o'zida "outbox" (jo'natmalar qutisi) vazifasini ham bajaradi:
bildirishnoma biznes amal bilan BITTA tranzaksiyada yoziladi. Bron tasdiqlansa-yu,
bildirishnoma yozilmay qolishi (yoki aksincha) mumkin emas. Telegram bot worker'i
(`python -m app.cli telegram-bot`) shu jadvaldan o'qib jo'natadi — biznes kodi o'zgarmaydi.
"""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Notification(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "notifications"
    __table_args__ = (
        Index("ix_notifications_user_id_created_at", "user_id", "created_at"),
        # Telegram navbati faqat hali yuborilmaganlarni qidiradi — qisman indeks kichik bo'lib qoladi.
        Index("ix_notifications_telegram_pending", "created_at", postgresql_where=text("telegram_sent_at IS NULL")),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    type: Mapped[str] = mapped_column(String(40))  # masalan "booking.HOST_APPROVED", "reminder.start"
    title: Mapped[str] = mapped_column(String(120))
    body: Mapped[str] = mapped_column(String(500))
    booking_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("bookings.id", ondelete="CASCADE"))
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Eslatmalar cron bilan qayta-qayta ishga tushadi; bir xil eslatma ikki marta yuborilmasin.
    dedupe_key: Mapped[str | None] = mapped_column(String(120), unique=True)
    # Telegram'ga yuborilgan (yoki yuborishga olingan) vaqt. NULL — hali navbatda (`telegram/service.py`).
    telegram_sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
