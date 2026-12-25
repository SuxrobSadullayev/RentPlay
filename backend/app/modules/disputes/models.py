"""Nizolar (TZ 11.4, 16.5, 17: disputes, dispute_evidence).

Nizo — bron bo'yicha tomonlar kelisha olmagan holat: zarar, yetishmovchilik, konsol
qaytarilmadi, e'londagidek emas... Admin dalillarni (dalolatnomalar, rasmlar, izohlar,
kerak bo'lsa chat) ko'rib, QAROR chiqaradi va u tarixda saqlanadi.

Platforma pulni o'zi ko'chirmaydi (escrow yo'q, TZ 12): qaror — "kim nima qilishi kerak"
degan rasmiy yozuv (depozitni qaytarish / ushlab qolish, pulni qaytarish kerakmi).
"""

import enum
import uuid
from datetime import datetime

from sqlalchemy import BigInteger, CheckConstraint, DateTime, Enum, ForeignKey, Index, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.modules.bookings.models import Party


def _enum(cls):
    return Enum(cls, native_enum=False, length=24)


class DisputeCategory(enum.StrEnum):
    DAMAGE = "DAMAGE"  # konsol yoki joystick shikastlangan
    MISSING_ITEMS = "MISSING_ITEMS"  # komplektatsiya to'liq emas
    NOT_RETURNED = "NOT_RETURNED"  # renter konsolni qaytarmayapti
    NOT_AS_DESCRIBED = "NOT_AS_DESCRIBED"  # e'londagidek emas / ishlamaydi
    RENTER_NO_SHOW = "RENTER_NO_SHOW"  # ijarachi konsolni olishga kelmadi (to'langan, topshirilmagan bron)
    OTHER = "OTHER"


class DisputeStatus(enum.StrEnum):
    OPEN = "OPEN"  # ochildi, admin hali olmagan
    UNDER_REVIEW = "UNDER_REVIEW"  # admin ko'rib chiqyapti
    RESOLVED = "RESOLVED"


class Resolution(enum.StrEnum):
    HOST_FAVOR = "HOST_FAVOR"
    RENTER_FAVOR = "RENTER_FAVOR"
    PARTIAL = "PARTIAL"  # ikkala tomon qisman haq
    NO_FAULT = "NO_FAULT"  # hech kim aybdor emas (masalan, zavod nuqsoni)


class DepositDecision(enum.StrEnum):
    RETURN = "RETURN"  # host depozitni to'liq qaytarishi kerak
    CLAIM = "CLAIM"  # host depozitning bir qismini yoki hammasini ushlab qoladi


class Dispute(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "disputes"
    __table_args__ = (
        CheckConstraint("claimed_amount IS NULL OR claimed_amount >= 0", name="claimed_non_negative"),
        CheckConstraint("awarded_amount IS NULL OR awarded_amount >= 0", name="awarded_non_negative"),
        # Hal qilingan nizoda qaror albatta bor.
        CheckConstraint("status <> 'RESOLVED' OR (resolution IS NOT NULL AND decision IS NOT NULL "
                        "AND resolved_at IS NOT NULL)", name="resolved_has_decision"),
        Index("ix_disputes_status_created_at", "status", "created_at"),
    )

    # unique: bitta bronda bitta nizo (hamma da'volar bitta ishda ko'riladi).
    booking_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("bookings.id", ondelete="RESTRICT"), unique=True)
    opened_by: Mapped[Party] = mapped_column(_enum(Party))
    opened_by_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    category: Mapped[DisputeCategory] = mapped_column(_enum(DisputeCategory))
    description: Mapped[str] = mapped_column(String(2000))
    claimed_amount: Mapped[int | None] = mapped_column(BigInteger)  # host talab qilayotgan summa (tiyin)
    status: Mapped[DisputeStatus] = mapped_column(_enum(DisputeStatus), default=DisputeStatus.OPEN)
    assigned_admin_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))

    # --- qaror
    resolution: Mapped[Resolution | None] = mapped_column(_enum(Resolution))
    decision: Mapped[str | None] = mapped_column(String(2000))
    deposit_decision: Mapped[DepositDecision | None] = mapped_column(_enum(DepositDecision))
    awarded_amount: Mapped[int | None] = mapped_column(BigInteger)  # host ushlab qolishi mumkin bo'lgan summa
    resolved_by_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    evidence: Mapped[list["DisputeEvidence"]] = relationship(
        cascade="all, delete-orphan", order_by="DisputeEvidence.created_at", lazy="selectin"
    )
    events: Mapped[list["DisputeEvent"]] = relationship(
        cascade="all, delete-orphan", order_by="DisputeEvent.created_at", lazy="selectin"
    )


class DisputeEvidence(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Dalil: izoh va ixtiyoriy rasm. O'zgartirilmaydi va o'chirilmaydi."""

    __tablename__ = "dispute_evidence"
    __table_args__ = (CheckConstraint("note IS NOT NULL OR image_key IS NOT NULL", name="not_empty"),)

    dispute_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("disputes.id", ondelete="CASCADE"), index=True)
    party: Mapped[Party] = mapped_column(_enum(Party))
    author_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    note: Mapped[str | None] = mapped_column(String(2000))
    image_key: Mapped[str | None] = mapped_column(String(200), unique=True)
    image_width: Mapped[int | None] = mapped_column(Integer)
    image_height: Mapped[int | None] = mapped_column(Integer)


class DisputeEvent(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """TZ 16.5 "Qaror tarixi": ochildi → admin oldi → qaror. Kim, qachon, nima."""

    __tablename__ = "dispute_events"

    dispute_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("disputes.id", ondelete="CASCADE"), index=True)
    action: Mapped[str] = mapped_column(String(40))
    actor_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    note: Mapped[str | None] = mapped_column(String(2000))
