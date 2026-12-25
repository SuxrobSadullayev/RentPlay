"""Bronlar (TZ 9, 17): bookings va booking_events.

Bron yaratilgan paytdagi narxlar BRONNING O'ZIGA ko'chirib yoziladi ("snapshot").
Host ertaga narxni o'zgartirsa ham, allaqachon qilingan bron eski narxda qoladi:
renter rozi bo'lgan summa — shu. Shuning uchun `daily_price`, `deposit_amount`,
komissiya foizi bu jadvalda takrorlanadi (bu normalizatsiyani buzish emas, tarix).

Pul tengliklari DB darajasida ham tekshiriladi (CHECK): masalan,
`total = ijara + yetkazib berish`. Hisob-kitobda xato bo'lsa, noto'g'ri summa saqlanmaydi.
"""

import enum
import uuid
from datetime import date, datetime

from sqlalchemy import BigInteger, CheckConstraint, Date, DateTime, Enum, ForeignKey, Index, Integer, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.modules.listings.models import Listing
from app.modules.users.models import User


class BookingStatus(enum.StrEnum):
    """TZ 9.4. To'liq ro'yxat; bu bosqichda ishlatilmaydiganlari keyingi bosqichlarda kerak bo'ladi."""

    PENDING_HOST = "PENDING_HOST"  # host javobini kutyapti
    HOST_APPROVED = "HOST_APPROVED"  # host rozi, renter to'lashi kerak
    AWAITING_PAYMENT = "AWAITING_PAYMENT"  # to'lov boshlangan (10-bosqich)
    PAID = "PAID"
    READY_FOR_HANDOVER = "READY_FOR_HANDOVER"  # 11-bosqich
    ACTIVE = "ACTIVE"  # konsol renter qo'lida
    RETURN_PENDING = "RETURN_PENDING"
    COMPLETED = "COMPLETED"

    REJECTED = "REJECTED"  # host rad etdi
    CANCELLED = "CANCELLED"  # renter yoki host bekor qildi
    EXPIRED = "EXPIRED"  # javob yoki to'lov muddati o'tdi
    PAYMENT_FAILED = "PAYMENT_FAILED"
    DISPUTED = "DISPUTED"
    REFUND_PENDING = "REFUND_PENDING"
    REFUNDED = "REFUNDED"


class Fulfillment(enum.StrEnum):
    """TZ 11: konsolni qanday topshirish."""

    PICKUP = "PICKUP"  # renter host manzilidan olib ketadi
    DELIVERY = "DELIVERY"  # host yetkazib beradi


class DepositStatus(enum.StrEnum):
    """TZ 12. MVP'da platforma depozitni USHLAB TURMAYDI (escrow yo'q): u tomonlar o'rtasida
    to'g'ridan-to'g'ri beriladi. Bu holat — tomonlar tasdiqlagan FAKTLAR qaydi, xolos.
    """

    NOT_REQUIRED = "NOT_REQUIRED"
    REQUIRED = "REQUIRED"  # e'londa depozit bor, hali berilmagan
    PAID = "PAID"  # platforma orqali to'langan (kelajakda, provayder qo'llab-quvvatlasa)
    HELD = "HELD"  # host topshirishda depozitni olganini tasdiqladi
    RELEASE_PENDING = "RELEASE_PENDING"  # bron yakunlandi, host depozitni qaytarishi kerak
    RELEASED = "RELEASED"  # host depozitni qaytarganini tasdiqladi
    CLAIMED = "CLAIMED"  # zarar uchun ushlab qolindi (nizo natijasi, 13-bosqich)
    DISPUTED = "DISPUTED"  # host zarar haqida xabar berdi
    REFUNDED = "REFUNDED"


class Party(enum.StrEnum):
    RENTER = "RENTER"
    HOST = "HOST"
    SYSTEM = "SYSTEM"  # masalan, muddat o'tgani uchun avtomatik EXPIRED


def _enum(e: type[enum.Enum]) -> Enum:
    return Enum(e, native_enum=False, length=24)


class Booking(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "bookings"
    __table_args__ = (
        CheckConstraint("end_date >= start_date", name="dates_order"),
        CheckConstraint("days = end_date - start_date + 1", name="days_match_dates"),
        CheckConstraint("renter_id <> host_id", name="not_own_listing"),
        CheckConstraint("rental_amount = daily_price * days", name="rental_amount_formula"),
        CheckConstraint("total_amount = rental_amount + delivery_fee", name="total_formula"),
        CheckConstraint("host_payout_amount = total_amount - commission_amount", name="payout_formula"),
        CheckConstraint("commission_amount >= 0 AND host_payout_amount >= 0", name="amounts_non_negative"),
        CheckConstraint("refund_amount IS NULL OR refund_amount BETWEEN 0 AND total_amount", name="refund_range"),
        # Pul qaytarilishi kerak bo'lgan bronda summa albatta ma'lum — "qancha?" degan savol qolmasin.
        CheckConstraint("status NOT IN ('REFUND_PENDING', 'REFUNDED') OR COALESCE(refund_amount, 0) > 0",
                        name="refund_amount_known"),
        # "Javob/to'lov kutilayotgan, muddati o'tgan bronlar" — muddatni tekshirish so'rovi uchun.
        Index("ix_bookings_status_expires_at", "status", "expires_at"),
    )

    # RESTRICT: bronlari bor e'lon/foydalanuvchini o'chirib bo'lmaydi — moliyaviy tarix.
    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("listings.id", ondelete="RESTRICT"), index=True)
    renter_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    # E'lon egasi takrorlanadi: "host'ga kelgan bronlar" so'rovi JOIN'siz va tez bo'lsin.
    host_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    status: Mapped[BookingStatus] = mapped_column(_enum(BookingStatus), default=BookingStatus.PENDING_HOST)

    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)  # shu kun ham kiradi
    days: Mapped[int] = mapped_column(Integer)

    fulfillment: Mapped[Fulfillment] = mapped_column(_enum(Fulfillment))
    delivery_address: Mapped[str | None] = mapped_column(String(300))
    renter_note: Mapped[str | None] = mapped_column(String(500))

    # --- Narx snapshot'i (tiyinda)
    daily_price: Mapped[int] = mapped_column(BigInteger)
    rental_amount: Mapped[int] = mapped_column(BigInteger)  # daily_price * days
    delivery_fee: Mapped[int] = mapped_column(BigInteger, default=0)
    total_amount: Mapped[int] = mapped_column(BigInteger)  # renter to'laydigan summa
    deposit_amount: Mapped[int] = mapped_column(BigInteger, default=0)  # TZ 12: hozircha faqat ma'lumot
    commission_bps: Mapped[int] = mapped_column(Integer)
    commission_amount: Mapped[int] = mapped_column(BigInteger)
    host_payout_amount: Mapped[int] = mapped_column(BigInteger)

    # --- Bekor qilish (TZ 9.5)
    # Bron yaratilgandagi siyosat nusxasi: [{"days_before": 2, "refund_bps": 10000}, ...] (cancellation.py).
    cancellation_policy: Mapped[list[dict]] = mapped_column(JSONB)
    # To'langan bron yopilganda ijarachiga qaytadigan summa. NULL — bunday bo'lmagan; 0 — qaytarilmaydi.
    refund_amount: Mapped[int | None] = mapped_column(BigInteger)

    # --- Muddatlar va yakun
    # PENDING_HOST: host javob berishi kerak bo'lgan vaqt; HOST_APPROVED: to'lov muddati;
    # PAID: konsol topshirilishi kerak bo'lgan muddat; RETURN_PENDING: host qabul qilishi kerak bo'lgan muddat.
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    approved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # REJECTED/CANCELLED/EXPIRED
    rejection_reason: Mapped[str | None] = mapped_column(String(500))
    cancelled_by: Mapped[Party | None] = mapped_column(_enum(Party))
    cancel_reason: Mapped[str | None] = mapped_column(String(500))

    # --- Topshirish, qaytarish, depozit (TZ 11, 12)
    deposit_status: Mapped[DepositStatus] = mapped_column(_enum(DepositStatus), default=DepositStatus.NOT_REQUIRED)
    handed_over_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # renter tasdiqlagan payt
    returned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    late_days: Mapped[int] = mapped_column(Integer, default=0)  # TZ 9.5: kechiktirilgan qaytarish
    damage_report: Mapped[str | None] = mapped_column(String(1000))

    listing: Mapped[Listing] = relationship(lazy="selectin")
    renter: Mapped[User] = relationship(foreign_keys=[renter_id], lazy="selectin")
    host: Mapped[User] = relationship(foreign_keys=[host_id], lazy="selectin")
    events: Mapped[list["BookingEvent"]] = relationship(
        cascade="all, delete-orphan", order_by="BookingEvent.created_at", lazy="selectin"
    )


class BookingEvent(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Bron tarixi (TZ 17 `booking_events`): har bir holat o'zgarishi — bitta qator.

    Nizo bo'lganda "kim, qachon, nima qildi?" degan savolga javob shu yerda.
    Qatorlar faqat qo'shiladi, o'zgartirilmaydi.
    """

    __tablename__ = "booking_events"

    booking_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("bookings.id", ondelete="CASCADE"), index=True)
    from_status: Mapped[BookingStatus | None] = mapped_column(_enum(BookingStatus))  # yaratilganda NULL
    to_status: Mapped[BookingStatus] = mapped_column(_enum(BookingStatus))
    actor: Mapped[Party] = mapped_column(_enum(Party))
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    note: Mapped[str | None] = mapped_column(String(500))
