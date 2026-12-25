"""Admin operatsiyalari (TZ 16.1, 16.4, 19.10): dashboard, bronlar, to'lovlar, chat shikoyatlari.

Pul ko'rsatkichlari LEDGER'dan olinadi, bronlardagi summalardan emas: ledger — pul
harakatining yagona haqiqati (qaytarishlar teskari yozuv sifatida allaqachon hisobga olingan).
    GMV (sof)   = PROVIDER_CLEARING yozuvlari yig'indisi (kirim − qaytarilgan)
    Komissiya   = −PLATFORM_REVENUE yig'indisi
    Qaytarilgan = PROVIDER_CLEARING'dagi manfiy yozuvlar
"""

import uuid
from datetime import UTC, date, datetime, time, timedelta

from sqlalchemy import Select, case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import tz
from app.core.exceptions import Conflict, NotFound, forbid_own_case
from app.core.pagination import PageParams
from app.modules.audit import service as audit
from app.modules.bookings.models import Booking, BookingStatus
from app.modules.disputes.models import Dispute, DisputeStatus
from app.modules.listings.models import Listing, ListingStatus
from app.modules.messaging.models import Message, MessageReport
from app.modules.payments.models import LedgerAccount, LedgerEntry, Payment, PaymentEvent, PaymentStatus, Provider
from app.modules.payouts.service import PayoutService
from app.modules.users.models import User, UserStatus


def _bounds(column, date_from: date | None, date_to: date | None) -> list:
    """Sanalar Toshkent vaqti bo'yicha, ikkalasi ham kiradi: [from 00:00, to+1 00:00)."""
    where = []
    if date_from:
        where.append(column >= datetime.combine(date_from, time.min, tz()))
    if date_to:
        where.append(column < datetime.combine(date_to + timedelta(days=1), time.min, tz()))
    return where


async def _paginate(db: AsyncSession, query: Select, page: PageParams) -> tuple[list, int]:
    total = await db.scalar(select(func.count()).select_from(query.order_by(None).subquery()))
    items = (await db.scalars(query.limit(page.limit).offset(page.offset))).all()
    return list(items), total or 0


class AdminOperations:
    def __init__(self, session: AsyncSession):
        self.db = session

    # ============================================================ dashboard (TZ 16.1)

    async def dashboard(self, date_from: date | None, date_to: date | None) -> dict:
        db = self.db
        ledger = _bounds(LedgerEntry.created_at, date_from, date_to)
        clearing = LedgerEntry.account == LedgerAccount.PROVIDER_CLEARING
        gmv, refunds, commission = (await db.execute(
            select(
                func.coalesce(func.sum(case((clearing, LedgerEntry.amount), else_=0)), 0),
                func.coalesce(func.sum(case((clearing & (LedgerEntry.amount < 0), -LedgerEntry.amount), else_=0)), 0),
                func.coalesce(func.sum(case((LedgerEntry.account == LedgerAccount.PLATFORM_REVENUE,
                                             -LedgerEntry.amount), else_=0)), 0),
            ).where(*ledger)
        )).one()

        booked = _bounds(Booking.created_at, date_from, date_to)
        bookings_total, bookings_completed, refund_pending = (await db.execute(
            select(func.count(),
                   func.count().filter(Booking.status == BookingStatus.COMPLETED),
                   func.count().filter(Booking.status == BookingStatus.REFUND_PENDING)).where(*booked)
        )).one()

        live_listing = (Listing.status == ListingStatus.ACTIVE)
        return {
            "users_total": await db.scalar(select(func.count()).select_from(User)
                                           .where(User.status != UserStatus.DELETED)),
            # "Faol host" — kamida bitta ACTIVE e'loni bor.
            "active_hosts": await db.scalar(select(func.count(func.distinct(Listing.owner_id))).where(live_listing)),
            "active_listings": await db.scalar(select(func.count()).select_from(Listing).where(live_listing)),
            "listings_pending_moderation": await db.scalar(
                select(func.count()).select_from(Listing).where(Listing.status == ListingStatus.PENDING_MODERATION)),
            "bookings_total": bookings_total,
            "bookings_completed": bookings_completed,
            "bookings_refund_pending": refund_pending,
            "gmv": gmv,
            "commission": commission,
            "refunds": refunds,
            "payouts_due": await PayoutService(db).due_total(),
            "open_disputes": await db.scalar(select(func.count()).select_from(Dispute)
                                             .where(Dispute.status != DisputeStatus.RESOLVED)),
            "open_message_reports": await db.scalar(select(func.count()).select_from(MessageReport)
                                                    .where(MessageReport.resolved_at.is_(None))),
        }

    # ============================================================ bronlar (TZ 16.4)

    async def bookings(self, page: PageParams, status: BookingStatus | None, user_id: uuid.UUID | None,
                       listing_id: uuid.UUID | None, date_from: date | None,
                       date_to: date | None) -> tuple[list[Booking], int]:
        query = select(Booking).where(*_bounds(Booking.created_at, date_from, date_to))
        if status:
            query = query.where(Booking.status == status)
        if user_id:
            query = query.where(or_(Booking.renter_id == user_id, Booking.host_id == user_id))
        if listing_id:
            query = query.where(Booking.listing_id == listing_id)
        return await _paginate(self.db, query.order_by(Booking.created_at.desc(), Booking.id), page)

    async def booking(self, booking_id: uuid.UUID) -> tuple[Booking, list[Payment], uuid.UUID | None]:
        booking = await self.db.get(Booking, booking_id, populate_existing=True)
        if booking is None:
            raise NotFound("Bron topilmadi", code="BOOKING_NOT_FOUND")
        payments = list(await self.db.scalars(select(Payment).where(Payment.booking_id == booking.id)
                                              .order_by(Payment.created_at)))
        dispute_id = await self.db.scalar(select(Dispute.id).where(Dispute.booking_id == booking.id))
        return booking, payments, dispute_id

    # ============================================================ to'lovlar

    async def payments(self, page: PageParams, status: PaymentStatus | None, provider: Provider | None,
                       booking_id: uuid.UUID | None) -> tuple[list[Payment], int]:
        query = select(Payment)
        if status:
            query = query.where(Payment.status == status)
        if provider:
            query = query.where(Payment.provider == provider)
        if booking_id:
            query = query.where(Payment.booking_id == booking_id)
        return await _paginate(self.db, query.order_by(Payment.created_at.desc(), Payment.id), page)

    async def payment(self, payment_id: uuid.UUID) -> tuple[Payment, list[PaymentEvent]]:
        """To'lov va provayder bilan BARCHA almashinuv (so'rov + javob) — nizoli to'lovlarni tekshirish uchun."""
        payment = await self.db.get(Payment, payment_id)
        if payment is None:
            raise NotFound("To'lov topilmadi", code="PAYMENT_NOT_FOUND")
        events = list(await self.db.scalars(
            select(PaymentEvent).where(PaymentEvent.provider_transaction_id == payment.provider_transaction_id)
            .order_by(PaymentEvent.created_at)))
        return payment, events

    # ============================================================ chat shikoyatlari

    async def message_reports(self, page: PageParams, resolved: bool | None,
                              sender_id: uuid.UUID | None = None) -> tuple[list, int]:
        query = select(MessageReport, Message).join(Message, Message.id == MessageReport.message_id)
        if sender_id:
            # Foydalanuvchi profilidagi "shikoyatlar tarixi" (TZ 16.2): uning xabarlariga tushgan shikoyatlar.
            query = query.where(Message.sender_id == sender_id)
        if resolved is not None:
            query = query.where(MessageReport.resolved_at.is_not(None) if resolved
                                else MessageReport.resolved_at.is_(None))
        total = await self.db.scalar(select(func.count()).select_from(query.order_by(None).subquery()))
        rows = (await self.db.execute(query.order_by(MessageReport.created_at, MessageReport.id)
                                      .limit(page.limit).offset(page.offset))).all()
        return list(rows), total or 0

    async def resolve_report(self, admin: User, report_id: uuid.UUID, note: str, ip: str | None) -> MessageReport:
        """Shikoyat ko'rib chiqildi. Kerak bo'lsa, admin yozuvchini alohida bloklaydi (PATCH /admin/users/.../status)."""
        report = await self.db.scalar(select(MessageReport).where(MessageReport.id == report_id).with_for_update())
        if report is None:
            raise NotFound("Shikoyat topilmadi", code="REPORT_NOT_FOUND")
        sender_id = await self.db.scalar(select(Message.sender_id).where(Message.id == report.message_id))
        forbid_own_case(admin.id, report.reporter_id, sender_id, what="shikoyat")
        if report.resolved_at is not None:
            raise Conflict("Shikoyat allaqachon ko'rib chiqilgan", code="REPORT_ALREADY_RESOLVED")
        report.resolved_at, report.resolved_by_id, report.resolution_note = datetime.now(UTC), admin.id, note
        audit.record(self.db, actor_id=admin.id, action="message_report.resolve", entity_type="message_report",
                     entity_id=report.id, data={"note": note}, ip_address=ip)
        await self.db.commit()
        await self.db.refresh(report)
        return report
