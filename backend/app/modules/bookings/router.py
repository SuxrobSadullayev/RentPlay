"""Bron endpoint'lari (TZ 19.6). `start`/`complete` — 11-bosqichda (topshirish va qaytarish)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.core.pagination import Page, Pagination
from app.modules.auth.dependencies import CurrentUser, DbSession
from app.modules.bookings.models import BookingStatus, Party
from app.modules.bookings.schemas import (
    BookingCreateIn,
    BookingOut,
    OptionalReasonIn,
    PaymentStartOut,
    QuoteIn,
    QuoteOut,
    ReasonIn,
)
from app.modules.bookings.service import BookingService
from app.modules.payments.payme import checkout_url

router = APIRouter(prefix="/bookings", tags=["bookings"])


def get_booking_service(db: DbSession) -> BookingService:
    return BookingService(db)


Service = Annotated[BookingService, Depends(get_booking_service)]


@router.post("/quote", response_model=QuoteOut)
async def quote(data: QuoteIn, service: Service) -> QuoteOut:
    """Narx tafsiloti — bron qilishdan oldin ko'rsatish uchun. Token shart emas."""
    return await service.quote(data)


@router.post("", response_model=BookingOut, status_code=status.HTTP_201_CREATED)
async def create_booking(data: BookingCreateIn, user: CurrentUser, service: Service):
    """Bron so'rovi (TZ 9.1). Kunlar darhol band qilinadi, host javobini kutadi."""
    return BookingOut.from_booking(await service.create(user, data), user.id)


@router.get("", response_model=Page[BookingOut])
async def my_bookings(user: CurrentUser, service: Service, page: Pagination,
                      as_party: Annotated[Party, "RENTER — mening bronlarim, HOST — menga kelganlar"] = Party.RENTER,
                      status: BookingStatus | None = None):
    items, total = await service.list_mine(user, as_party, page, status)
    return Page(items=[BookingOut.from_booking(b, user.id) for b in items], total=total,
                limit=page.limit, offset=page.offset)


@router.get("/{booking_id}", response_model=BookingOut)
async def get_booking(booking_id: uuid.UUID, user: CurrentUser, service: Service):
    return BookingOut.from_booking(await service.get(user, booking_id), user.id)


@router.post("/{booking_id}/approve", response_model=BookingOut)
async def approve(booking_id: uuid.UUID, user: CurrentUser, service: Service):
    """Host tasdiqlaydi → renter to'lashi kerak (muddat bilan)."""
    return BookingOut.from_booking(await service.approve(user, booking_id), user.id)


@router.post("/{booking_id}/reject", response_model=BookingOut)
async def reject(booking_id: uuid.UUID, data: ReasonIn, user: CurrentUser, service: Service):
    """Host rad etadi (sabab majburiy). Kunlar bo'shaydi."""
    return BookingOut.from_booking(await service.reject(user, booking_id, data.reason), user.id)


@router.post("/{booking_id}/cancel", response_model=BookingOut)
async def cancel(booking_id: uuid.UUID, user: CurrentUser, service: Service,
                 data: OptionalReasonIn | None = None):
    """To'lovdan oldin bekor qilish (renter yoki host). Sabab ixtiyoriy — body yubormasa ham bo'ladi."""
    reason = data.reason if data else None
    return BookingOut.from_booking(await service.cancel(user, booking_id, reason), user.id)


@router.post("/{booking_id}/pay", response_model=PaymentStartOut)
async def pay(booking_id: uuid.UUID, user: CurrentUser, service: Service) -> PaymentStartOut:
    """To'lovni boshlash (TZ 10.1): Payme sahifasi manzili. Bron PAID bo'lishi — faqat Payme xabari bilan."""
    booking = await service.start_payment(user, booking_id)
    return PaymentStartOut(checkout_url=checkout_url(booking), amount=booking.total_amount,
                           pay_until=booking.expires_at, booking=BookingOut.from_booking(booking, user.id))
