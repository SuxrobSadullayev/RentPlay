"""Host'larga pul o'tkazish (TZ 10.4) — qo'lda, admin orqali.

- payout_cards  — host pulni qaysi kartaga oladi (bitta host — bitta karta).
- payouts       — admin yuborgan har bir o'tkazma. Karta ma'lumoti NUSXALANADI: host kartani keyin
                  o'zgartirsa ham, "pul qayerga ketgan edi?" degan savolga javob qoladi.
- payout_items  — o'tkazma qaysi bronlar uchun. `booking_id` UNIQUE: bitta bron uchun ikki marta to'lab bo'lmaydi.

Karta raqamining o'zi faqat adminga (o'tkazish uchun) ko'rinadi; host'ga ham, tarixda ham — oxirgi 4 raqam.
"""

import uuid
from datetime import date

from sqlalchemy import BigInteger, CheckConstraint, Date, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin


class PayoutCard(TimestampMixin, Base):
    __tablename__ = "payout_cards"

    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    number: Mapped[str] = mapped_column(String(16))
    holder: Mapped[str] = mapped_column(String(100))

    @property
    def last4(self) -> str:
        return self.number[-4:]


class Payout(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "payouts"
    __table_args__ = (CheckConstraint("amount > 0", name="amount_positive"),)

    host_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    amount: Mapped[int] = mapped_column(BigInteger)  # tiyin; payout_items yig'indisi
    card_last4: Mapped[str] = mapped_column(String(4))
    card_holder: Mapped[str] = mapped_column(String(100))
    reference: Mapped[str] = mapped_column(String(100))  # bank o'tkazmasi raqami
    paid_on: Mapped[date] = mapped_column(Date)
    created_by_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))


class PayoutItem(Base):
    __tablename__ = "payout_items"

    booking_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("bookings.id", ondelete="RESTRICT"), primary_key=True)
    payout_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("payouts.id", ondelete="RESTRICT"), index=True)
    amount: Mapped[int] = mapped_column(BigInteger)
