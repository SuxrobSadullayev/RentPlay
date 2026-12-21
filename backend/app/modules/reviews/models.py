"""Sharhlar (TZ 14, 17: reviews).

Har bir yakunlangan bronda ikkita sharh bo'lishi mumkin:
    renter → host (va e'lon) haqida,   host → renter haqida.

"Ikki tomonlama yopiq" (double-blind): sharh darhol hammaga ko'rinmaydi.
`published_at` qo'yilganda ochiladi — ikkala tomon yozganda yoki muddat tugaganda.
Shunda hech kim boshqasining bahosini ko'rib, "qasos" sharh yoza olmaydi.

Sharh yozilgandan keyin o'zgartirilmaydi (bosim ostida "bahoni o'zgartir" yo'q).
Admin haqoratli sharhni yashirishi mumkin — o'chirmaydi (TZ 14, 16).
"""

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Enum, ForeignKey, Index, SmallInteger, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.modules.bookings.models import Party
from app.modules.users.models import User


class Review(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "reviews"
    __table_args__ = (
        UniqueConstraint("booking_id", "author_role", name="uq_reviews_booking_id_author_role"),
        CheckConstraint("rating BETWEEN 1 AND 5", name="rating_range"),
        CheckConstraint("author_role IN ('RENTER', 'HOST')", name="author_is_party"),
        CheckConstraint("author_id <> subject_id", name="not_self"),
        Index("ix_reviews_listing_id_published_at", "listing_id", "published_at"),
        Index("ix_reviews_subject_id_author_role", "subject_id", "author_role"),
    )

    booking_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("bookings.id", ondelete="RESTRICT"))
    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("listings.id", ondelete="RESTRICT"))
    author_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    subject_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"))
    author_role: Mapped[Party] = mapped_column(Enum(Party, native_enum=False, length=24))
    rating: Mapped[int] = mapped_column(SmallInteger)
    comment: Mapped[str | None] = mapped_column(String(1000))

    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    hidden_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    hidden_reason: Mapped[str | None] = mapped_column(String(500))
    hidden_by_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))

    author: Mapped[User] = relationship(foreign_keys=[author_id], lazy="selectin")
