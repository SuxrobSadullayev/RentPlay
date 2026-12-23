"""E'lon endpoint'lari (TZ 19.3, 19.10).

Uch router — uch xil auditoriya:
- router        /listings        — ommaviy o'qish (token shart emas) + host amallari
- host_router   /host/listings   — host o'z e'lonlarini ko'radi (barcha holatlarda)
- admin_router  /admin/listings  — moderatsiya; himoya router darajasida
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Query, Request, UploadFile, status

from app.core.config import get_settings
from app.core.exceptions import AppError
from app.core.pagination import Page, Pagination
from app.core.storage import Storage, get_storage
from app.modules.auth.dependencies import CurrentUser, DbSession, require_roles
from app.modules.listings.models import ListingStatus
from app.modules.listings.schemas import (
    ListingAdminOut,
    CatalogFilters,
    ImageOrderIn,
    ListingCardOut,
    ListingCreateIn,
    ListingOwnerOut,
    ListingPublicOut,
    ListingUpdateIn,
    ModelSummaryOut,
    RejectIn,
)
from app.modules.listings.service import ListingService
from app.modules.users.models import Role, User

router = APIRouter(prefix="/listings", tags=["listings"])
host_router = APIRouter(
    prefix="/host/listings", tags=["host"], dependencies=[Depends(require_roles(Role.HOST))]
)
admin_router = APIRouter(
    prefix="/admin/listings",
    tags=["admin"],
    dependencies=[Depends(require_roles(Role.ADMIN, Role.SUPER_ADMIN))],
)

# Host amallari ommaviy router'da (TZ yo'llari: POST /listings, PATCH /listings/:id),
# shuning uchun ular uchun himoya har endpoint'da alohida.
Host = Annotated[User, Depends(require_roles(Role.HOST))]


def get_listing_service(db: DbSession, storage: Annotated[Storage, Depends(get_storage)]) -> ListingService:
    return ListingService(db, storage)


Service = Annotated[ListingService, Depends(get_listing_service)]


def _ip(request: Request) -> str | None:
    return request.client.host if request.client else None


def _page(items, total, page, schema) -> Page:
    return Page(items=[schema.from_listing(x) for x in items], total=total,
                limit=page.limit, offset=page.offset)


# ================================================================ ommaviy

@router.get("", response_model=Page[ListingCardOut])
async def catalog(service: Service, page: Pagination, filters: Annotated[CatalogFilters, Query()]):
    """Katalog: filtrlar va saralash (TZ 5). Bo'sh natija — `total: 0` (matnni frontend ko'rsatadi, TZ 5.4)."""
    items, total = await service.search(page, filters)
    return _page(items, total, page, ListingCardOut)


@router.get("/models", response_model=list[ModelSummaryOut])
async def model_summary(service: Service):
    """Model bo'yicha xulosa (bosh sahifa reklamasi): "PlayStation 5 — kuniga X so'mdan, N ta e'lon".

    `/{slug}` dan OLDIN e'lon qilingan: aks holda "models" so'zi slug deb tushunilardi.
    E'lonsiz modellar ro'yxatda yo'q.
    """
    return [ModelSummaryOut(console_model=m, listings_count=c, min_daily_price=p)
            for m, c, p in await service.model_summary()]


@router.get("/{slug}", response_model=ListingPublicOut)
async def get_listing(slug: str, service: Service):
    """E'lon sahifasi (TZ 6). Aniq manzil bu yerda yo'q."""
    return ListingPublicOut.from_listing(await service.get_public(slug))


# ================================================================ host amallari

@router.post("", response_model=ListingOwnerOut, status_code=status.HTTP_201_CREATED)
async def create_listing(data: ListingCreateIn, user: Host, service: Service):
    """Yangi e'lon DRAFT holatida yaratiladi."""
    return ListingOwnerOut.from_listing(await service.create(user, data))


@router.patch("/{listing_id}", response_model=ListingOwnerOut)
async def update_listing(listing_id: uuid.UUID, data: ListingUpdateIn, user: Host, service: Service):
    """Faol e'lon mazmuni o'zgarsa, u qayta moderatsiyaga ketadi."""
    return ListingOwnerOut.from_listing(await service.update(user, listing_id, data))


@router.delete("/{listing_id}", status_code=status.HTTP_204_NO_CONTENT)
async def archive_listing(listing_id: uuid.UUID, user: Host, service: Service, request: Request) -> None:
    """O'chirish = arxivlash (soft delete)."""
    await service.archive(user, listing_id, _ip(request))


@router.post("/{listing_id}/submit", response_model=ListingOwnerOut)
async def submit_listing(listing_id: uuid.UUID, user: Host, service: Service):
    """Moderatsiyaga yuborish (TZ 8.7)."""
    return ListingOwnerOut.from_listing(await service.submit(user, listing_id))


@router.post("/{listing_id}/pause", response_model=ListingOwnerOut)
async def pause_listing(listing_id: uuid.UUID, user: Host, service: Service):
    return ListingOwnerOut.from_listing(await service.pause(user, listing_id))


@router.post("/{listing_id}/resume", response_model=ListingOwnerOut)
async def resume_listing(listing_id: uuid.UUID, user: Host, service: Service):
    return ListingOwnerOut.from_listing(await service.resume(user, listing_id))


@router.post("/{listing_id}/images", response_model=ListingOwnerOut, status_code=status.HTTP_201_CREATED)
async def upload_image(listing_id: uuid.UUID, user: Host, service: Service,
                       file: Annotated[UploadFile, File(description="JPG, PNG yoki WebP")]):
    """Bitta rasm yuklash (multipart/form-data). Bir nechta rasm — bir nechta so'rov:
    shunda har biri uchun alohida xato/progress ko'rsatish oson."""
    limit = get_settings().listing_image_max_mb * 1024 * 1024
    # Limitdan +1 bayt o'qiymiz: fayl kattami-yo'qmi bilish uchun shu yetarli,
    # butun 500 MB'lik faylni xotiraga o'qish shart emas.
    raw = await file.read(limit + 1)
    if not raw:
        raise AppError("Fayl bo'sh", code="INVALID_IMAGE")
    return ListingOwnerOut.from_listing(await service.add_image(user, listing_id, raw))


@router.delete("/{listing_id}/images/{image_id}", response_model=ListingOwnerOut)
async def delete_image(listing_id: uuid.UUID, image_id: uuid.UUID, user: Host, service: Service):
    return ListingOwnerOut.from_listing(await service.delete_image(user, listing_id, image_id))


@router.put("/{listing_id}/images/order", response_model=ListingOwnerOut)
async def reorder_images(listing_id: uuid.UUID, data: ImageOrderIn, user: Host, service: Service):
    """Rasmlar tartibi. Birinchisi asosiy rasm bo'ladi."""
    return ListingOwnerOut.from_listing(await service.reorder_images(user, listing_id, data.image_ids))


# ================================================================ host ro'yxati

@host_router.get("", response_model=Page[ListingOwnerOut])
async def my_listings(user: CurrentUser, service: Service, page: Pagination,
                      status: ListingStatus | None = None):
    items, total = await service.list_own(user, page, status)
    return _page(items, total, page, ListingOwnerOut)


@host_router.get("/{listing_id}", response_model=ListingOwnerOut)
async def my_listing(listing_id: uuid.UUID, user: CurrentUser, service: Service):
    return ListingOwnerOut.from_listing(await service.get_own(user, listing_id))


# ================================================================ admin

@admin_router.get("", response_model=Page[ListingAdminOut])
async def admin_list(service: Service, page: Pagination, status: ListingStatus | None = None,
                     owner_id: uuid.UUID | None = None):
    """`?status=PENDING_MODERATION` — moderatsiya navbati (eng eskisi birinchi)."""
    items, total = await service.list_for_admin(page, status, owner_id)
    return _page(items, total, page, ListingAdminOut)


@admin_router.get("/{listing_id}", response_model=ListingAdminOut)
async def admin_get(listing_id: uuid.UUID, service: Service):
    return ListingAdminOut.from_listing(await service.get_for_admin(listing_id))


@admin_router.post("/{listing_id}/approve", response_model=ListingAdminOut)
async def admin_approve(listing_id: uuid.UUID, actor: CurrentUser, service: Service, request: Request):
    return ListingAdminOut.from_listing(await service.approve(actor, listing_id, _ip(request)))


@admin_router.post("/{listing_id}/reject", response_model=ListingAdminOut)
async def admin_reject(listing_id: uuid.UUID, data: RejectIn, actor: CurrentUser, service: Service,
                       request: Request):
    """Rad etish — sabab majburiy (host nimani tuzatishni bilsin)."""
    return ListingAdminOut.from_listing(await service.reject(actor, listing_id, data.reason, _ip(request)))


@admin_router.post("/{listing_id}/hide", response_model=ListingAdminOut)
async def admin_hide(listing_id: uuid.UUID, data: RejectIn, actor: CurrentUser, service: Service, request: Request):
    """E'lonni katalogdan yashirish (shikoyat, qoidabuzarlik). Sabab majburiy, host uni ko'radi."""
    return ListingAdminOut.from_listing(await service.hide(actor, listing_id, data.reason, _ip(request)))


@admin_router.post("/{listing_id}/unhide", response_model=ListingAdminOut)
async def admin_unhide(listing_id: uuid.UUID, actor: CurrentUser, service: Service, request: Request):
    return ListingAdminOut.from_listing(await service.unhide(actor, listing_id, _ip(request)))
