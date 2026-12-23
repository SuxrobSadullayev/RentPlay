"""Sharhlar va reyting (TZ 14).

Qoidalar:
- Faqat COMPLETED bron, faqat uning ishtirokchisi, yakunlangandan keyin 14 kun ichida, bir marta.
  "Reyting faqat haqiqiy ijara tajribasiga bog'lanadi" — bronsiz sharh yozib bo'lmaydi.
- Ikki tomonlama yopiq: sharh ikkala tomon yozganda yoki 14 kun tugaganda ochiladi
  (`publish_due` — EXPIRED kabi "dangasa": o'qishda va CLI orqali).
- E'lon reytingi = renter'larning OCHILGAN va YASHIRILMAGAN sharhlari o'rtachasi.
  Har o'zgarishda (ochilish, yashirish, qaytarish) noldan QAYTA HISOBLANADI — "+1/-1"
  kabi qo'shib-ayirish xatolari to'planib qolmaydi.
"""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import Conflict, NotFound, forbid_own_case
from app.core.pagination import PageParams
from app.modules.audit import service as audit
from app.modules.bookings.models import Booking, BookingStatus, Party
from app.modules.bookings.service import BookingService
from app.modules.listings.models import Listing
from app.modules.reviews.models import Review
from app.modules.reviews.schemas import (
    BookingReviewsOut,
    RatingSummary,
    ReviewIn,
    ReviewOut,
    ReviewsPage,
)
from app.modules.users.models import User


class ReviewNotFound(NotFound):
    code = "REVIEW_NOT_FOUND"


def visible():
    """Ommaga ko'rinadigan sharh: ochilgan va admin yashirmagan."""
    return (Review.published_at.is_not(None), Review.hidden_at.is_(None))


async def publish_due(db: AsyncSession, *conditions) -> int:
    """Muddati tugagan yopiq sharhlarni ochish. Commit qilmaydi — chaqiruvchi qiladi."""
    window = timedelta(days=get_settings().review_window_days)
    rows = (await db.execute(
        update(Review)
        .where(Review.published_at.is_(None), Review.booking_id == Booking.id,
               Booking.completed_at <= func.now() - window, *conditions)
        .values(published_at=func.now())
        .returning(Review.listing_id)
    )).all()
    for listing_id in {r.listing_id for r in rows}:
        await recompute_listing_rating(db, listing_id)
    return len(rows)


async def recompute_listing_rating(db: AsyncSession, listing_id: uuid.UUID) -> None:
    about_listing = (Review.listing_id == listing_id, Review.author_role == Party.RENTER, *visible())
    await db.execute(
        update(Listing).where(Listing.id == listing_id).values(
            rating_avg=select(func.round(func.avg(Review.rating), 2)).where(*about_listing).scalar_subquery(),
            rating_count=select(func.count()).select_from(Review).where(*about_listing).scalar_subquery(),
        )
    )


class ReviewService:
    def __init__(self, session: AsyncSession):
        self.db = session
        self.settings = get_settings()
        self.bookings = BookingService(session)

    # ============================================================ yozish

    async def create(self, user: User, data: ReviewIn) -> ReviewOut:
        # Bron qatori qulflanadi: ikki tomon bir vaqtda yozsa ham "ikkinchisi yozdimi?" degan
        # tekshiruv aniq bo'ladi va ikkala sharh birga ochiladi.
        booking = await self.bookings.lock_for_action(user, data.booking_id)
        self._check_window(booking)
        role = Party.RENTER if user.id == booking.renter_id else Party.HOST
        existing = await self._by_role(booking.id)
        if role in existing:
            raise Conflict("Bu bron uchun sharh allaqachon yozilgan", code="ALREADY_REVIEWED")

        review = Review(
            booking_id=booking.id, listing_id=booking.listing_id, author_id=user.id,
            subject_id=booking.host_id if role == Party.RENTER else booking.renter_id,
            author_role=role, rating=data.rating, comment=data.comment,
        )
        self.db.add(review)
        other = existing.get(Party.HOST if role == Party.RENTER else Party.RENTER)
        if other is not None:
            # Ikkala tomon yozdi — ikkalasi ham hoziroq ochiladi.
            now = datetime.now(UTC)
            review.published_at = other.published_at or now
            other.published_at = other.published_at or now
            await self.db.flush()
            await recompute_listing_rating(self.db, booking.listing_id)
        await self.db.commit()
        await self.db.refresh(review)
        return ReviewOut.from_review(review)

    # ============================================================ o'qish

    async def for_booking(self, user: User, booking_id: uuid.UUID) -> BookingReviewsOut:
        booking = await self.bookings.get(user, booking_id)
        await publish_due(self.db, Review.booking_id == booking.id)
        await self.db.commit()
        reviews = await self._by_role(booking.id)
        my_role = Party.RENTER if user.id == booking.renter_id else Party.HOST
        mine = reviews.get(my_role)
        theirs = reviews.get(Party.HOST if my_role == Party.RENTER else Party.RENTER)
        if theirs is not None and (theirs.published_at is None or theirs.hidden_at is not None):
            theirs = None  # yopiq davr: boshqa tomonning bahosi ko'rinmaydi
        deadline = self._deadline(booking)
        return BookingReviewsOut(
            can_review=mine is None and deadline is not None and deadline > datetime.now(UTC),
            review_deadline=deadline,
            mine=ReviewOut.from_review(mine) if mine else None,
            theirs=ReviewOut.from_review(theirs) if theirs else None,
        )

    async def for_listing(self, listing_id: uuid.UUID, page: PageParams) -> ReviewsPage:
        listing = await self.db.get(Listing, listing_id)
        if listing is None:
            raise NotFound("E'lon topilmadi", code="LISTING_NOT_FOUND")
        await publish_due(self.db, Review.listing_id == listing_id)
        await self.db.commit()
        await self.db.refresh(listing)
        where = (Review.listing_id == listing_id, Review.author_role == Party.RENTER, *visible())
        items, total = await self._page(where, page)
        summary = RatingSummary(average=listing.rating_avg, count=listing.rating_count)
        return ReviewsPage(summary=summary, items=items, total=total, limit=page.limit, offset=page.offset)

    async def for_user(self, user_id: uuid.UUID, as_role: Party, page: PageParams) -> ReviewsPage:
        """`as_role=HOST` — foydalanuvchi host sifatida olgan sharhlar (renter'lar yozgan)."""
        if await self.db.get(User, user_id) is None:
            raise NotFound("Foydalanuvchi topilmadi", code="USER_NOT_FOUND")
        await publish_due(self.db, Review.subject_id == user_id)
        await self.db.commit()
        author_role = Party.RENTER if as_role == Party.HOST else Party.HOST
        where = (Review.subject_id == user_id, Review.author_role == author_role, *visible())
        avg, count = (await self.db.execute(select(func.round(func.avg(Review.rating), 2), func.count())
                                            .select_from(Review).where(*where))).one()
        items, total = await self._page(where, page)
        return ReviewsPage(summary=RatingSummary(average=avg, count=count), items=items, total=total,
                           limit=page.limit, offset=page.offset)

    # ============================================================ admin (TZ 14, 16)

    async def admin_list(self, hidden: bool | None, page: PageParams) -> tuple[list[Review], int]:
        await publish_due(self.db)
        await self.db.commit()
        where = []
        if hidden is not None:
            where.append(Review.hidden_at.is_not(None) if hidden else Review.hidden_at.is_(None))
        total = await self.db.scalar(select(func.count()).select_from(Review).where(*where))
        rows = await self.db.scalars(select(Review).where(*where).order_by(Review.created_at.desc(), Review.id)
                                     .limit(page.limit).offset(page.offset))
        return list(rows), total

    async def hide(self, admin: User, review_id: uuid.UUID, reason: str, ip: str | None) -> Review:
        review = await self._get_locked(review_id)
        forbid_own_case(admin.id, review.author_id, review.subject_id, what="sharh")
        if review.hidden_at is not None:
            raise Conflict("Sharh allaqachon yashirilgan", code="ALREADY_HIDDEN")
        review.hidden_at, review.hidden_reason, review.hidden_by_id = datetime.now(UTC), reason, admin.id
        return await self._moderated(admin, review, "review.hide", {"reason": reason}, ip)

    async def unhide(self, admin: User, review_id: uuid.UUID, ip: str | None) -> Review:
        review = await self._get_locked(review_id)
        forbid_own_case(admin.id, review.author_id, review.subject_id, what="sharh")
        if review.hidden_at is None:
            raise Conflict("Sharh yashirilmagan", code="NOT_HIDDEN")
        old_reason = review.hidden_reason
        review.hidden_at = review.hidden_reason = review.hidden_by_id = None
        return await self._moderated(admin, review, "review.unhide", {"previous_reason": old_reason}, ip)

    # ============================================================ yordamchilar

    def _deadline(self, booking: Booking) -> datetime | None:
        if booking.status != BookingStatus.COMPLETED or booking.completed_at is None:
            return None
        return booking.completed_at + timedelta(days=self.settings.review_window_days)

    def _check_window(self, booking: Booking) -> None:
        deadline = self._deadline(booking)
        if deadline is None:
            raise Conflict("Sharhni faqat yakunlangan bron uchun yozish mumkin", code="REVIEW_NOT_ALLOWED")
        if deadline <= datetime.now(UTC):
            raise Conflict("Sharh yozish muddati tugagan", code="REVIEW_WINDOW_CLOSED")

    async def _by_role(self, booking_id: uuid.UUID) -> dict[Party, Review]:
        rows = await self.db.scalars(select(Review).where(Review.booking_id == booking_id))
        return {r.author_role: r for r in rows}

    async def _page(self, where, page: PageParams) -> tuple[list[ReviewOut], int]:
        total = await self.db.scalar(select(func.count()).select_from(Review).where(*where))
        rows = await self.db.scalars(select(Review).where(*where)
                                     .order_by(Review.published_at.desc(), Review.id)
                                     .limit(page.limit).offset(page.offset))
        return [ReviewOut.from_review(r) for r in rows], total

    async def _get_locked(self, review_id: uuid.UUID) -> Review:
        review = await self.db.scalar(select(Review).where(Review.id == review_id).with_for_update()
                                      .execution_options(populate_existing=True))
        if review is None:
            raise ReviewNotFound("Sharh topilmadi")
        return review

    async def _moderated(self, admin: User, review: Review, action: str, data: dict, ip: str | None) -> Review:
        await self.db.flush()
        await recompute_listing_rating(self.db, review.listing_id)
        audit.record(self.db, actor_id=admin.id, action=action, entity_type="review", entity_id=review.id,
                     data=data, ip_address=ip)
        await self.db.commit()
        await self.db.refresh(review)
        return review
