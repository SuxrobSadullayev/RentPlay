"""Topshirish va qaytarish dalolatnomalari (TZ 11.3, 11.4, 17: handover_records, handover_photos).

Qoida: konsolni BERUVCHI tomon dalolatnoma yaratadi (rasm + komplektatsiya + holat),
QABUL QILUVCHI tomon uni tasdiqlaydi.

    Topshirish: host yaratadi  → renter tasdiqlaydi
    Qaytarish:  renter yaratadi → host tasdiqlaydi (yoki zarar haqida xabar beradi)

Nizo bo'lganda (13-bosqich) "konsol qanday holatda berilgan va qanday qaytgan?"
degan savolga shu ikki dalolatnoma va ulardagi rasmlar javob beradi. Shuning uchun
dalolatnoma yaratilgandan keyin o'zgartirilmaydi.
"""

import enum
import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, Integer, SmallInteger, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.modules.bookings.models import Party


class HandoverKind(enum.StrEnum):
    HANDOVER = "HANDOVER"  # host → renter
    RETURN = "RETURN"  # renter → host


class HandoverRecord(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "handover_records"
    # Har bir bronda bittadan topshirish va qaytarish dalolatnomasi.
    __table_args__ = (UniqueConstraint("booking_id", "kind", name="uq_handover_records_booking_id_kind"),)

    booking_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("bookings.id", ondelete="RESTRICT"))
    kind: Mapped[HandoverKind] = mapped_column(Enum(HandoverKind, native_enum=False, length=20))
    created_by: Mapped[Party] = mapped_column(Enum(Party, native_enum=False, length=24))
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))

    # TZ 11.3: komplektatsiya va tashqi holat — e'londagi bilan solishtiriladi.
    controllers_count: Mapped[int] = mapped_column(SmallInteger)
    has_hdmi_cable: Mapped[bool] = mapped_column(Boolean)
    has_power_cable: Mapped[bool] = mapped_column(Boolean)
    has_charging_cable: Mapped[bool] = mapped_column(Boolean)
    condition_note: Mapped[str] = mapped_column(String(1000))

    # Qabul qiluvchi tomonning tasdig'i ("ikki tomon tasdig'i", TZ 11.3).
    confirmed_by_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    late_days: Mapped[int] = mapped_column(Integer, default=0)  # faqat RETURN uchun

    photos: Mapped[list["HandoverPhoto"]] = relationship(
        cascade="all, delete-orphan", order_by="HandoverPhoto.sort_order", lazy="selectin"
    )


class HandoverPhoto(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "handover_photos"

    record_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("handover_records.id", ondelete="CASCADE"), index=True)
    storage_key: Mapped[str] = mapped_column(String(200), unique=True)
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)
    sort_order: Mapped[int] = mapped_column(SmallInteger, default=0)
