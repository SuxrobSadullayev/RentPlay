"""Sharh endpoint'lari (TZ 19.8) va admin moderatsiyasi."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, status

from app.core.pagination import Page, Pagination
from app.modules.auth.dependencies import CurrentUser, DbSession, require_roles
from app.modules.bookings.models import Party
from app.modules.reviews.schemas import BookingReviewsOut, HideIn, ReviewAdminOut, ReviewIn, ReviewOut, ReviewsPage
from app.modules.reviews.service import ReviewService
from app.modules.users.models import Role, User

router = APIRouter(tags=["reviews"])
admin_router = APIRouter(prefix="/admin/reviews", tags=["admin"])

Admin = Annotated[User, Depends(require_roles(Role.ADMIN, Role.SUPER_ADMIN))]


def get_review_service(db: DbSession) -> ReviewService:
    return ReviewService(db)


Service = Annotated[ReviewService, Depends(get_review_service)]


def _ip(request: Request) -> str | None:
    return request.client.host if request.client else None


@router.post("/reviews", response_model=ReviewOut, status_code=status.HTTP_201_CREATED)
async def create_review(data: ReviewIn, user: CurrentUser, service: Service):
    """Yakunlangan bron bo'yicha sharh. Boshqa tomon ham yozguncha (yoki 14 kun o'tguncha) yopiq."""
    return await service.create(user, data)


@router.get("/bookings/{booking_id}/reviews", response_model=BookingReviewsOut)
async def booking_reviews(booking_id: uuid.UUID, user: CurrentUser, service: Service):
    return await service.for_booking(user, booking_id)


@router.get("/listings/{listing_id}/reviews", response_model=ReviewsPage)
async def listing_reviews(listing_id: uuid.UUID, service: Service, page: Pagination):
    """Ochiq: e'lon haqidagi sharhlar va o'rtacha reyting."""
    return await service.for_listing(listing_id, page)


@router.get("/users/{user_id}/reviews", response_model=ReviewsPage)
async def user_reviews(
    user_id: uuid.UUID, service: Service, page: Pagination,
    role: Annotated[Party, Query(description="HOST — host sifatida olgan sharhlari, RENTER — ijarachi sifatida")]
    = Party.HOST,
):
    return await service.for_user(user_id, role, page)


@admin_router.get("", response_model=Page[ReviewAdminOut])
async def admin_reviews(_: Admin, service: Service, page: Pagination, hidden: bool | None = None):
    items, total = await service.admin_list(hidden, page)
    return Page(items=[ReviewAdminOut.from_review(r) for r in items], total=total, limit=page.limit,
                offset=page.offset)


@admin_router.post("/{review_id}/hide", response_model=ReviewAdminOut)
async def hide_review(review_id: uuid.UUID, data: HideIn, admin: Admin, service: Service, request: Request):
    """Haqoratli sharhni yashirish (o'chirilmaydi — qaror tarixi saqlanadi)."""
    return ReviewAdminOut.from_review(await service.hide(admin, review_id, data.reason, _ip(request)))


@admin_router.post("/{review_id}/unhide", response_model=ReviewAdminOut)
async def unhide_review(review_id: uuid.UUID, admin: Admin, service: Service, request: Request):
    return ReviewAdminOut.from_review(await service.unhide(admin, review_id, _ip(request)))
