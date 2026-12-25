"""Ledger yozuvlari (TZ 17) — pul harakatlarining yagona yoziladigan joyi. Commit qilmaydi.

To'langan bron yopilganda pul IKKI bosqichda harakat qiladi (misol: 450 000 to'langan, 50% qaytadi):

    1. Qaror (bekor qilish / nizo) — `accrue_refund`: endi bu pulning egasi boshqa
         HOST_PAYABLE       +202 500     host'ga qarzimiz kamaydi (405 000 → 202 500)
         PLATFORM_REVENUE    +22 500     komissiyamiz ham kamaydi (45 000 → 22 500)
         REFUND_PAYABLE     −225 000     ijarachiga qarzimiz paydo bo'ldi
    2. Pul haqiqatan qaytarildi — `settle_refund`:
         REFUND_PAYABLE     +225 000     qarz uzildi
         PROVIDER_CLEARING  −225 000     pul hisobdan chiqdi

Bir bosqichda yozilsa, qaror bilan o'tkazma orasida (kunlar) HOST_PAYABLE "host'ga 405 000 qarzmiz"
deb yolg'on ko'rsatib turardi va host'ga ortiqcha pul o'tkazib yuborilishi mumkin edi.

Host'ga o'tkazma — `record_payout`: HOST_PAYABLE + (qarz uzildi), PAYOUTS_SENT −. PROVIDER_CLEARING'dan ayirilmaydi:
undagi manfiy yozuvlar dashboard'da "ijarachiga qaytarilgan" deb hisoblanadi.
"""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import Conflict
from app.modules.bookings.cancellation import split
from app.modules.bookings.models import Booking
from app.modules.payments.models import LedgerAccount, LedgerEntry, Payment, PaymentStatus

A = LedgerAccount


def _post(db: AsyncSession, payment: Payment, description: str, amounts: dict[LedgerAccount, int]) -> None:
    assert sum(amounts.values()) == 0, "Ledger yozuvlari yig'indisi 0 bo'lishi shart"
    group = uuid.uuid4()
    for account, amount in amounts.items():
        if amount:
            db.add(LedgerEntry(entry_group=group, booking_id=payment.booking_id, payment_id=payment.id,
                               account=account, amount=amount, description=description[:200]))


def record_payment(db: AsyncSession, booking: Booking, payment: Payment) -> None:
    _post(db, payment, "Payme to'lovi", {A.PROVIDER_CLEARING: booking.total_amount,
                                         A.HOST_PAYABLE: -booking.host_payout_amount,
                                         A.PLATFORM_REVENUE: -booking.commission_amount})


def record_payout(db: AsyncSession, booking_id: uuid.UUID, amount: int, description: str) -> None:
    """Admin host'ga shu bron uchun pul o'tkazdi (payouts/service.py)."""
    group = uuid.uuid4()
    for account, signed in ((A.HOST_PAYABLE, amount), (A.PAYOUTS_SENT, -amount)):
        db.add(LedgerEntry(entry_group=group, booking_id=booking_id, account=account, amount=signed,
                           description=description[:200]))


def reverse_payment(db: AsyncSession, booking: Booking, payment: Payment, description: str) -> None:
    """Bronga tegilmasdan to'lovning o'zi bekor qilindi: to'lov yozuvining aynan teskarisi."""
    _post(db, payment, description, {A.PROVIDER_CLEARING: -booking.total_amount,
                                     A.HOST_PAYABLE: booking.host_payout_amount,
                                     A.PLATFORM_REVENUE: booking.commission_amount})


async def accrue_refund(db: AsyncSession, booking: Booking) -> None:
    """1-bosqich: `booking.refund_amount` ijarachiga qaytarilishi kerak bo'ldi."""
    payment = await _payment(db, booking, PaymentStatus.SUCCESS)
    kept = split(booking, booking.refund_amount)
    _post(db, payment, "Qaytarish kerak", {A.HOST_PAYABLE: booking.host_payout_amount - kept.payout,
                                           A.PLATFORM_REVENUE: booking.commission_amount - kept.commission,
                                           A.REFUND_PAYABLE: -kept.refund})
    payment.status = PaymentStatus.REFUND_PENDING


async def settle_refund(db: AsyncSession, booking: Booking, description: str) -> None:
    """2-bosqich: pul qaytarildi."""
    payment = await _payment(db, booking, PaymentStatus.REFUND_PENDING)
    _post(db, payment, description, {A.REFUND_PAYABLE: booking.refund_amount,
                                     A.PROVIDER_CLEARING: -booking.refund_amount})
    payment.status = (PaymentStatus.REFUNDED if booking.refund_amount == booking.total_amount
                      else PaymentStatus.PARTIALLY_REFUNDED)


async def _payment(db: AsyncSession, booking: Booking, status: PaymentStatus) -> Payment:
    payment = await db.scalar(select(Payment).where(Payment.booking_id == booking.id, Payment.status == status)
                              .with_for_update())
    if payment is None:
        raise Conflict("Bu bron uchun muvaffaqiyatli to'lov topilmadi", code="NO_SUCCESSFUL_PAYMENT")
    return payment
