"""Sharh shakllari."""

import uuid
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints

from app.modules.bookings.models import Party
from app.modules.reviews.models import Review


class ReviewIn(BaseModel):
    booking_id: uuid.UUID
    rating: Annotated[int, Field(ge=1, le=5)]
    comment: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=1000)] | None = None


class HideIn(BaseModel):
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=500)]


class AuthorOut(BaseModel):
    id: uuid.UUID
    first_name: str


class ReviewOut(BaseModel):
    id: uuid.UUID
    booking_id: uuid.UUID
    listing_id: uuid.UUID
    author: AuthorOut
    author_role: Party
    rating: int
    comment: str | None
    published: bool
    created_at: datetime

    @classmethod
    def from_review(cls, r: Review) -> "ReviewOut":
        return cls(id=r.id, booking_id=r.booking_id, listing_id=r.listing_id,
                   author=AuthorOut(id=r.author.id, first_name=r.author.first_name), author_role=r.author_role,
                   rating=r.rating, comment=r.comment, published=r.published_at is not None, created_at=r.created_at)


class ReviewAdminOut(ReviewOut):
    subject_id: uuid.UUID
    hidden_at: datetime | None
    hidden_reason: str | None

    @classmethod
    def from_review(cls, r: Review) -> "ReviewAdminOut":
        return cls(**ReviewOut.from_review(r).model_dump(), subject_id=r.subject_id, hidden_at=r.hidden_at,
                   hidden_reason=r.hidden_reason)


class RatingSummary(BaseModel):
    average: float | None
    count: int


class ReviewsPage(BaseModel):
    summary: RatingSummary
    items: list[ReviewOut]
    total: int
    limit: int
    offset: int


class BookingReviewsOut(BaseModel):
    """Bron sahifasi uchun: mening sharhim va (ochilgan bo'lsa) boshqa tomonning sharhi."""

    can_review: bool
    review_deadline: datetime | None
    mine: ReviewOut | None
    theirs: ReviewOut | None  # yopiq davrda None — hatto yozilgan bo'lsa ham
