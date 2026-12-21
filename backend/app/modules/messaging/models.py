"""Chat (TZ 13, 17: conversations, messages).

Har bir bron uchun bitta suhbat (TZ: "booking bilan bog'lash"). Unda ikki ishtirokchi
bo'ladi: renter va host. Boshqa hech kim — hatto admin ham — oddiy endpoint orqali uni ko'rmaydi.
Admin faqat sabab ko'rsatib kiradi va bu audit log'ga yoziladi.

Tartib: har xabar bazadan o'suvchi `seq` raqamini oladi. `created_at` bunga yaramaydi:
Postgres'da now() — tranzaksiya BOSHLANGAN vaqt, ikki xabarning vaqti bir xil bo'lishi
yoki kechroq yozilgan xabar "oldinroq" ko'rinishi mumkin.

"O'qilgan" holati har bir xabar uchun alohida bayroq emas, balki har bir ishtirokchi uchun
bitta raqam: "seq'i shu raqamgacha bo'lgan hamma xabarni o'qidim". 1000 ta xabar
o'qilganda 1000 ta qator emas, bitta qator yangilanadi.
"""

import uuid
from datetime import datetime

from sqlalchemy import (BigInteger, Boolean, CheckConstraint, DateTime, ForeignKey, Identity, Index, Integer, String,
                        Text, UniqueConstraint)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin


class Conversation(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "conversations"

    # unique: bitta bronga bitta suhbat (ikki marta "ochish" ikkinchisini yaratmaydi).
    booking_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("bookings.id", ondelete="RESTRICT"), unique=True)
    renter_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    host_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    last_message_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    renter_last_read_seq: Mapped[int] = mapped_column(BigInteger, default=0)
    host_last_read_seq: Mapped[int] = mapped_column(BigInteger, default=0)


class Message(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "messages"
    __table_args__ = (
        CheckConstraint("body IS NOT NULL OR image_key IS NOT NULL", name="not_empty"),
        # Asosiy so'rovlar: "shu suhbatning xabarlari, tartib bo'yicha" va "o'qilmaganlar soni".
        Index("ix_messages_conversation_id_seq", "conversation_id", "seq"),
    )

    seq: Mapped[int] = mapped_column(BigInteger, Identity(), unique=True)

    conversation_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("conversations.id", ondelete="CASCADE"))
    sender_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    body: Mapped[str | None] = mapped_column(Text)
    # Kontakt yashirilgan bo'lsa — asl matn SAQLANMAYDI (bazada ham kontakt qolmasin).
    was_masked: Mapped[bool] = mapped_column(Boolean, default=False)
    image_key: Mapped[str | None] = mapped_column(String(200))
    image_width: Mapped[int | None] = mapped_column(Integer)
    image_height: Mapped[int | None] = mapped_column(Integer)


class MessageReport(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """TZ 13 "Shikoyat qilish": haqorat, firibgarlik, spam. Admin ko'rib chiqadi."""

    __tablename__ = "message_reports"
    # Bitta odam bitta xabarga bir marta shikoyat qiladi.
    __table_args__ = (UniqueConstraint("message_id", "reporter_id", name="uq_message_reports_message_id_reporter_id"),)

    message_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("messages.id", ondelete="CASCADE"), index=True)
    reporter_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    reason: Mapped[str] = mapped_column(String(500))
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    resolved_by_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    resolution_note: Mapped[str | None] = mapped_column(String(500))
