"""Bron shakllari.

Kontaktlar (telefon, aniq manzil) faqat TO'LOVDAN keyin ochiladi. Ertaroq
ochilsa, tomonlar platformani chetlab o'tib naqd kelishib olishlari mumkin:
platforma komissiyasiz qoladi, renter va host esa himoyasiz (TZ 6.4, 11.2).
"""

import uuid
from datetime import date, datetime, timedelta
from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints, model_validator

from app.core.config import CancellationTier
from app.core.storage import get_storage
from app.modules.bookings.cancellation import split
from app.modules.bookings.models import Booking, BookingEvent, BookingStatus, DepositStatus, Fulfillment, Party
from app.modules.users.schemas import PublicUserOut

Reason = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=500)]

# Shu holatlarda tomonlar bir-birining telefoni va aniq manzilni ko'radi.
CONTACTS_VISIBLE = {
    BookingStatus.PAID, BookingStatus.READY_FOR_HANDOVER, BookingStatus.ACTIVE,
    BookingStatus.RETURN_PENDING, BookingStatus.COMPLETED, BookingStatus.DISPUTED,
}


class QuoteIn(BaseModel):
    listing_id: uuid.UUID
    start_date: date
    end_date: date
    fulfillment: Fulfillment = Fulfillment.PICKUP

    @model_validator(mode="after")
    def check_dates(self) -> "QuoteIn":
        if self.end_date < self.start_date:
            raise ValueError("end_date start_date'dan oldin bo'lmasin")
        return self


class BookingCreateIn(QuoteIn):
    delivery_address: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=300)] | None = None
    renter_note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)] | None = None
    # TZ 9.3 "narx o'zgarmaganligini tekshiradi": renter ekranda ko'rgan summa.
    # Server o'zi hisoblagan summa bilan farq qilsa — bron yaratilmaydi (409 PRICE_CHANGED).
    expected_total: int

    @model_validator(mode="after")
    def check_delivery(self) -> "BookingCreateIn":
        if self.fulfillment == Fulfillment.DELIVERY and not self.delivery_address:
            raise ValueError("Yetkazib berish uchun manzil kiriting")
        if self.fulfillment == Fulfillment.PICKUP and self.delivery_address:
            raise ValueError("Olib ketishda yetkazib berish manzili kerak emas")
        return self


class ReasonIn(BaseModel):
    reason: Reason


class CancelIn(BaseModel):
    reason: Reason | None = None  # to'langan bronni host bekor qilsa — majburiy
    # To'langan bron uchun majburiy: foydalanuvchi ekranda ko'rgan qaytarish summasi (`/cancel-quote`).
    # Yarim tunda pog'ona o'zgarib qolsa — bron bekor qilinmaydi (409 REFUND_CHANGED), yangi summa ko'rsatiladi.
    expected_refund: Annotated[int, Field(ge=0)] | None = None


class CancellationTierOut(BaseModel):
    """`last_day` kunigacha (shu kun ham kiradi) ijarachi bekor qilsa, `refund_bps` qaytadi (10000 = 100%)."""

    days_before: int
    refund_bps: int
    last_day: date

    @classmethod
    def from_policy(cls, policy: list[dict], start: date) -> "list[CancellationTierOut]":
        tiers = [CancellationTier.model_validate(t) for t in policy]
        return [cls(days_before=t.days_before, refund_bps=t.refund_bps, last_day=start - timedelta(days=t.days_before))
                for t in tiers]


class CancelQuoteOut(BaseModel):
    """Hozir bekor qilinsa nima bo'ladi. Pul — tiyinda."""

    paid: bool  # false — to'lov qilinmagan, qaytariladigan pul yo'q
    refund_bps: int
    refund_amount: int  # ijarachiga qaytadi
    kept_amount: int  # qaytarilmaydi
    host_payout_amount: int | None  # qaytarilmagan qismdan host'ga tegadigani — faqat host'ga ko'rinadi
    reason_required: bool


class QuoteOut(BaseModel):
    """Narx tafsiloti (TZ 9.1, 4-qadam: "Narxni ko'radi"). Hammasi tiyinda."""

    days: int
    daily_price: int
    rental_amount: int
    delivery_fee: int
    total_amount: int
    deposit_amount: int  # alohida, ma'lumot uchun (TZ 12)
    cancellation_policy: list[CancellationTierOut]  # bron qilishdan OLDIN ko'rsatiladi


class BookingListingOut(BaseModel):
    id: uuid.UUID
    slug: str
    title: str
    main_image_url: str | None


class BookingEventOut(BaseModel):
    from_status: BookingStatus | None
    to_status: BookingStatus
    actor: Party
    note: str | None
    created_at: datetime

    @classmethod
    def from_event(cls, e: BookingEvent) -> "BookingEventOut":
        return cls(from_status=e.from_status, to_status=e.to_status, actor=e.actor, note=e.note,
                   created_at=e.created_at)


class ContactsOut(BaseModel):
    host_phone: str
    renter_phone: str
    pickup_address: str | None


class BookingOut(BaseModel):
    id: uuid.UUID
    status: BookingStatus
    listing: BookingListingOut
    renter: PublicUserOut
    host: PublicUserOut
    start_date: date
    end_date: date
    days: int
    fulfillment: Fulfillment
    delivery_address: str | None
    renter_note: str | None

    daily_price: int
    rental_amount: int
    delivery_fee: int
    total_amount: int
    deposit_amount: int
    # Komissiya va host'ga tushadigan summa — faqat host'ga ko'rinadi (pastga qarang).
    commission_amount: int | None
    host_payout_amount: int | None
    cancellation_policy: list[CancellationTierOut]
    refund_amount: int | None  # to'langan bron yopilganda: ijarachiga qaytadigan summa (0 — qaytarilmaydi)
    host_final_payout_amount: int | None  # shunday bronda host'ga qoladigan summa — faqat host'ga

    expires_at: datetime | None
    rejection_reason: str | None
    cancelled_by: Party | None
    cancel_reason: str | None
    deposit_status: DepositStatus
    handed_over_at: datetime | None
    returned_at: datetime | None
    completed_at: datetime | None
    late_days: int
    damage_report: str | None
    contacts: ContactsOut | None
    events: list[BookingEventOut]
    created_at: datetime

    @classmethod
    def from_booking(cls, b: Booking, viewer_id: uuid.UUID) -> "BookingOut":
        is_host = viewer_id == b.host_id
        images = b.listing.images
        contacts = None
        if b.status in CONTACTS_VISIBLE:
            contacts = ContactsOut(host_phone=b.host.phone, renter_phone=b.renter.phone,
                                   pickup_address=b.listing.pickup_address
                                   if b.fulfillment == Fulfillment.PICKUP else None)
        return cls(
            id=b.id, status=b.status,
            listing=BookingListingOut(
                id=b.listing.id, slug=b.listing.slug, title=b.listing.title,
                main_image_url=get_storage().url(images[0].storage_key) if images else None,
            ),
            renter=PublicUserOut.from_user(b.renter), host=PublicUserOut.from_user(b.host),
            start_date=b.start_date, end_date=b.end_date, days=b.days, fulfillment=b.fulfillment,
            delivery_address=b.delivery_address, renter_note=b.renter_note,
            daily_price=b.daily_price, rental_amount=b.rental_amount, delivery_fee=b.delivery_fee,
            total_amount=b.total_amount, deposit_amount=b.deposit_amount,
            commission_amount=b.commission_amount if is_host else None,
            host_payout_amount=b.host_payout_amount if is_host else None,
            cancellation_policy=CancellationTierOut.from_policy(b.cancellation_policy, b.start_date),
            refund_amount=b.refund_amount,
            host_final_payout_amount=split(b, b.refund_amount).payout
            if is_host and b.refund_amount is not None else None,
            expires_at=b.expires_at, rejection_reason=b.rejection_reason,
            cancelled_by=b.cancelled_by, cancel_reason=b.cancel_reason, deposit_status=b.deposit_status,
            handed_over_at=b.handed_over_at, returned_at=b.returned_at, completed_at=b.completed_at,
            late_days=b.late_days, damage_report=b.damage_report, contacts=contacts,
            events=[BookingEventOut.from_event(e) for e in b.events], created_at=b.created_at,
        )


class PaymentStartOut(BaseModel):
    """Renter shu URL'ga yo'naltiriladi (Payme to'lov sahifasi)."""

    checkout_url: str
    amount: int
    pay_until: datetime | None
    booking: BookingOut
