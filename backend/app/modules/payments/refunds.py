"""Qo'lda pul qaytarish: REFUND_PENDING → REFUNDED.

REFUND_PENDING qayerdan keladi: to'langan bron bekor qilindi, konsol topshirilmadi yoki nizo qarori.
Summa — `booking.refund_amount` (to'liq yoki qisman), admin uni o'zgartira olmaydi.

Nega qo'lda: to'lovni o'zimiz qaytarish uchun Payme'ning alohida (receipts) API'si va
shartnomasi kerak — MVP'da yo'q. Admin pulni bank/karta orqali qaytaradi va bu yerda
QAYD qiladi: o'tkazma raqami (reference), ledger'da teskari yozuvlar, audit, bildirishnoma.

Payme tarafidagi holat (provider_state = 2) o'zgartirilmaydi: Payme bu qaytarish haqida
bilmaydi va CheckTransaction'ga to'g'ri (ular bilgan) javob qaytishi kerak.
"""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import Conflict, NotFound, forbid_own_case
from app.modules.audit import service as audit
from app.modules.bookings.models import Booking, BookingStatus, Party
from app.modules.bookings.service import BookingService
from app.modules.payments import ledger
from app.modules.users.models import User


async def mark_refunded(db: AsyncSession, admin: User, booking_id: uuid.UUID, reference: str,
                        ip: str | None) -> Booking:
    booking = await db.scalar(select(Booking).where(Booking.id == booking_id).with_for_update()
                              .execution_options(populate_existing=True))
    if booking is None:
        raise NotFound("Bron topilmadi", code="BOOKING_NOT_FOUND")
    forbid_own_case(admin.id, booking.renter_id, booking.host_id, what="bron")
    if booking.status != BookingStatus.REFUND_PENDING:
        raise Conflict("Faqat REFUND_PENDING holatidagi bron qaytarilgan deb belgilanadi",
                       code="NOT_REFUND_PENDING")
    # Ledger'da ijarachiga qarz uziladi; to'lov — bizning hisobimizda qaytarilgan, provider_state o'zgarmaydi.
    await ledger.settle_refund(db, booking, f"Qo'lda qaytarildi: {reference}")
    await BookingService(db).transition(booking, BookingStatus.REFUNDED, Party.SYSTEM, admin.id,
                                        note=f"Qo'lda qaytarildi: {reference}")
    audit.record(db, actor_id=admin.id, action="booking.mark_refunded", entity_type="booking",
                 entity_id=booking.id, data={"reference": reference, "amount": booking.refund_amount},
                 ip_address=ip)
    await db.commit()
    await db.refresh(booking)
    return booking
