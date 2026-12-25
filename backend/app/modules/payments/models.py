"""To'lovlar (TZ 10, 17): payments, payment_events, ledger_entries.

- payments        — provayderdagi har bir tranzaksiya (Payme'da bitta bron uchun bir nechta
                    bo'lishi mumkin: birinchisi bekor bo'lsa, renter qayta urinadi).
- payment_events  — Payme'dan kelgan HAR BIR so'rov va bizning javobimiz, o'zgarishsiz.
                    Nizo yoki tushunarsiz holatda "Payme aslida nima yuborgan edi?" degan savolga javob.
- ledger_entries  — pul harakatlari daftari (ikki tomonlama yozuv, double-entry).

Ikki tomonlama yozuv (buxgalteriyaning 500 yillik usuli): har bir pul harakati kamida
ikki qatordan iborat va ularning yig'indisi har doim 0. Masalan, 450 000 so'm to'landi:

    PROVIDER_CLEARING   +450 000   (pul Payme hisobiga tushdi — biz undan olamiz)
    HOST_PAYABLE        −405 000   (shu qismi host'ga qarzimiz)
    PLATFORM_REVENUE     −45 000   (komissiya — platforma daromadi)
                         ───────
                               0

Qaytarishda oraliq hisob — REFUND_PAYABLE (ledger.py). Yig'indi 0 bo'lmasa — qayerdadir pul "paydo bo'lgan" yoki "yo'qolgan", ya'ni xato bor.
Qatorlar hech qachon o'zgartirilmaydi va o'chirilmaydi: xato yoki qaytarish teskari
yozuv bilan tuzatiladi (tarix to'liq saqlanadi).
"""

import enum
import uuid
from typing import Any

from sqlalchemy import BigInteger, Enum, ForeignKey, SmallInteger, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin


class PaymentStatus(enum.StrEnum):
    """TZ 10.2."""

    CREATED = "CREATED"
    PENDING = "PENDING"  # Payme tranzaksiyani ochdi, pul hali yechilmagan
    SUCCESS = "SUCCESS"
    FAILED = "FAILED"
    CANCELLED = "CANCELLED"  # yechilmasdan bekor bo'ldi (masalan, 12 soat ichida to'lanmadi)
    REFUND_PENDING = "REFUND_PENDING"
    REFUNDED = "REFUNDED"  # yechilgan pul qaytarildi
    PARTIALLY_REFUNDED = "PARTIALLY_REFUNDED"


class Provider(enum.StrEnum):
    PAYME = "PAYME"
    CLICK = "CLICK"  # TZ: keyingi bosqich


class LedgerAccount(enum.StrEnum):
    PROVIDER_CLEARING = "PROVIDER_CLEARING"  # provayderdagi (Payme) bizga tegishli pul
    HOST_PAYABLE = "HOST_PAYABLE"  # host'larga to'lanishi kerak bo'lgan pul
    PLATFORM_REVENUE = "PLATFORM_REVENUE"  # komissiya
    REFUND_PAYABLE = "REFUND_PAYABLE"  # ijarachilarga qaytarilishi kerak bo'lgan, hali yuborilmagan pul
    PAYOUTS_SENT = "PAYOUTS_SENT"  # host'larga o'tkazilgan pul. Bizda qolgan pul = PROVIDER_CLEARING + PAYOUTS_SENT


def _enum(e: type[enum.Enum]) -> Enum:
    return Enum(e, native_enum=False, length=24)


class Payment(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "payments"

    booking_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("bookings.id", ondelete="RESTRICT"), index=True)
    provider: Mapped[Provider] = mapped_column(_enum(Provider))
    # TZ 10.3 "har bir tranzaksiya uchun unique ID". UNIQUE — takroriy CreateTransaction
    # ikkinchi qator ocholmaydi, hatto ikki so'rov bir vaqtda kelsa ham.
    provider_transaction_id: Mapped[str] = mapped_column(String(64), unique=True)
    amount: Mapped[int] = mapped_column(BigInteger)  # tiyin
    status: Mapped[PaymentStatus] = mapped_column(_enum(PaymentStatus))

    # Payme protokoli maydonlari (vaqtlar — millisekundda, Payme formatida).
    provider_state: Mapped[int] = mapped_column(SmallInteger)  # 1, 2, -1, -2
    provider_time: Mapped[int] = mapped_column(BigInteger)  # Payme tranzaksiyani ochgan vaqt
    create_time: Mapped[int] = mapped_column(BigInteger)  # biz qayd etgan vaqt
    perform_time: Mapped[int | None] = mapped_column(BigInteger)
    cancel_time: Mapped[int | None] = mapped_column(BigInteger)
    cancel_reason: Mapped[int | None] = mapped_column(SmallInteger)


class PaymentEvent(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "payment_events"

    provider: Mapped[Provider] = mapped_column(_enum(Provider))
    method: Mapped[str] = mapped_column(String(64))
    provider_transaction_id: Mapped[str | None] = mapped_column(String(64), index=True)
    request: Mapped[dict[str, Any]] = mapped_column(JSONB)
    response: Mapped[dict[str, Any]] = mapped_column(JSONB)
    ip_address: Mapped[str | None] = mapped_column(String(45))


class LedgerEntry(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "ledger_entries"

    # Bitta pul harakatining barcha qatorlari bir xil `entry_group` ga ega; ularning yig'indisi 0.
    entry_group: Mapped[uuid.UUID] = mapped_column(index=True)
    booking_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("bookings.id", ondelete="RESTRICT"), index=True)
    payment_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("payments.id", ondelete="RESTRICT"))
    account: Mapped[LedgerAccount] = mapped_column(_enum(LedgerAccount))
    amount: Mapped[int] = mapped_column(BigInteger)  # ishorali: + debet, − kredit
    description: Mapped[str] = mapped_column(String(200))
