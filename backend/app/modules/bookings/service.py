"""Bron qoidalari (TZ 9).

Holatlar mashinasi — `TRANSITIONS` jadvali. Holat FAQAT `_transition()` orqali o'zgaradi:
u ruxsatni tekshiradi, tarixga (booking_events) yozadi va kerak bo'lsa kunlarni bo'shatadi.
Kodning boshqa joyida `booking.status = ...` yozilmaydi (TZ 9.4: "faqat ruxsat etilgan
server transition orqali").

    PENDING_HOST ──approve──► HOST_APPROVED ──(10-bosqich: to'lov)──► AWAITING_PAYMENT ──► PAID ...
         │                         │
         ├─reject──► REJECTED      ├─cancel──► CANCELLED
         ├─cancel──► CANCELLED     └─muddat──► EXPIRED
         └─muddat──► EXPIRED

To'lovdan keyin (TZ 9.5, cancellation.py):

    PAID ──host topshirdi──► READY_FOR_HANDOVER ...
      ├─bekor qilish / topshirish muddati o'tdi──► REFUND_PENDING ──admin pulni qaytardi──► REFUNDED
      ├─bekor qilish, qaytariladigan pul yo'q────► CANCELLED
      └─host: "ijarachi kelmadi"─────────────────► DISPUTED (admin hal qiladi)

Kunlar bron YARATILGANDA band qilinadi (TZ 9.3: bir-biriga tegadigan faol bronlar bo'lmasin)
va bron yopilganda (rad, bekor, muddat) bo'shatiladi. Band qilish bron bilan BITTA
tranzaksiyada: "bron bor, kunlar band emas" holati bo'lishi mumkin emas.

Muddat (`expires_at`) — "dangasa" (lazy) usulda: alohida fon jarayoni hali yo'q (Redis keyin).
Muddati o'tgan bronlar har safar ularga tegadigan so'rovda yopiladi:
  - yangi bron yaratishda (shu e'lon bo'yicha) — eskisi kunlarni bekorga ushlab turmasin;
  - bronni ko'rish va ro'yxatda;
  - har qanday amalda (approve, cancel...) — muddati o'tganini tasdiqlab bo'lmaydi.
Bundan tashqari `python -m app.cli expire-bookings` — cron orqali hammasini tozalaydi.
"""

import logging
import uuid
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import Select, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import end_of_day, today
from app.core.config import get_settings
from app.core.exceptions import AppError, Conflict, Forbidden, NotFound
from app.core.pagination import PageParams
from app.modules.availability.models import BlockKind
from app.modules.availability.service import AvailabilityService
from app.modules.bookings.cancellation import FULL, refund_for, renter_refund_bps, split
from app.modules.bookings.models import Booking, BookingEvent, BookingStatus, DepositStatus, Fulfillment, Party
from app.modules.bookings.schemas import (
    BookingCreateIn,
    CancelIn,
    CancellationTierOut,
    CancelQuoteOut,
    QuoteIn,
    QuoteOut,
)
from app.modules.listings.models import Listing, ListingStatus
from app.modules.notifications.service import format_sum, notify_admins, notify_booking
from app.modules.payments import ledger
from app.modules.payments.models import Payment, PaymentStatus
from app.modules.users.models import User

logger = logging.getLogger("rentplay.bookings")
B = BookingStatus
MAX_RENTAL_DAYS = 90

TRANSITIONS: dict[BookingStatus, set[BookingStatus]] = {
    B.PENDING_HOST: {B.HOST_APPROVED, B.REJECTED, B.CANCELLED, B.EXPIRED},
    B.HOST_APPROVED: {B.AWAITING_PAYMENT, B.CANCELLED, B.EXPIRED},
    B.AWAITING_PAYMENT: {B.PAID, B.PAYMENT_FAILED, B.CANCELLED, B.EXPIRED},
    # PAID → REFUNDED: Payme to'langan tranzaksiyani bekor qilganda (pul qaytarildi).
    # REFUND_PENDING / CANCELLED: to'lovdan keyin bekor qilish yoki konsol topshirilmadi (TZ 9.5).
    # DISPUTED: host "ijarachi kelmadi" dedi.
    B.PAID: {B.REFUNDED, B.READY_FOR_HANDOVER, B.REFUND_PENDING, B.CANCELLED, B.DISPUTED},
    # TZ 11: host topshirdi → renter tasdiqlaydi → ... → renter qaytardi → host qabul qiladi.
    B.READY_FOR_HANDOVER: {B.ACTIVE, B.DISPUTED},
    B.ACTIVE: {B.RETURN_PENDING, B.DISPUTED},
    B.RETURN_PENDING: {B.COMPLETED, B.DISPUTED},
    # Nizo faqat admin qarori bilan yopiladi (disputes/service.py).
    B.DISPUTED: {B.COMPLETED, B.REFUND_PENDING, B.CANCELLED},
    # Admin pulni qo'lda qaytarib, qayd qilganda (payments/refunds.py) yoki Payme orqali qaytarganda.
    B.REFUND_PENDING: {B.REFUNDED},
}
# Javob yoki to'lov kutilayotgan holatlar — ularning `expires_at` muddati bor.
WAITING = {B.PENDING_HOST, B.HOST_APPROVED, B.AWAITING_PAYMENT}
# `expires_at` o'tganda avtomatik yopiladigan holatlar (`_close_overdue`): to'lovdan keyin ham muddat bor —
# PAID: konsol topshirilishi, RETURN_PENDING: qaytarilgani qabul qilinishi kerak.
TIMED = WAITING | {B.PAID, B.RETURN_PENDING}
# Bu holatlarga o'tganda bron yopiladi va kunlar bo'shaydi (REFUND_PENDING'da faqat pul qaytarish qoladi).
CLOSING = {B.REJECTED, B.CANCELLED, B.EXPIRED, B.PAYMENT_FAILED, B.REFUND_PENDING, B.REFUNDED}
# Kunlarni egallab turgan, "tirik" bronlar (e'lonni o'chirishga to'sqinlik qiladi).
LIVE = WAITING | {B.PAID, B.READY_FOR_HANDOVER, B.ACTIVE, B.RETURN_PENDING, B.DISPUTED}


class BookingNotFound(NotFound):
    code = "BOOKING_NOT_FOUND"


class BookingStatusConflict(Conflict):
    code = "BOOKING_STATUS_CONFLICT"


class BookingInvalid(AppError):
    code = "BOOKING_INVALID"


def has_pending_payment():
    """Bronda hozir ochiq (yechilishi kutilayotgan) to'lov tranzaksiyasi bormi.

    Bunday bron muddati o'tsa ham EXPIRED qilinmaydi: renter aynan shu paytda Payme
    sahifasida karta ma'lumotini kiritayotgan bo'lishi mumkin. Aks holda pul yechilib,
    bron esa yopilgan (kunlar boshqaga berilgan) bo'lib qolardi. Payme tranzaksiyasining
    o'z muddati bor (12 soat) — u tugasa, Payme o'zi CancelTransaction yuboradi.
    """
    return select(Payment.id).where(Payment.booking_id == Booking.id,
                                    Payment.status == PaymentStatus.PENDING).exists()


class BookingService:
    def __init__(self, session: AsyncSession):
        self.db = session
        self.settings = get_settings()
        self.calendar = AvailabilityService(session)

    # ============================================================ narx

    async def quote(self, data: QuoteIn) -> QuoteOut:
        listing = await self._bookable_listing(data.listing_id)
        return self._price(listing, data.start_date, data.end_date, data.fulfillment)

    def _price(self, listing: Listing, start: date, end: date, fulfillment: Fulfillment) -> QuoteOut:
        """Narx FAQAT serverda hisoblanadi. Frontend yuborgan summaga hech qachon ishonilmaydi."""
        if start < today():
            raise BookingInvalid("Boshlanish sanasi o'tgan kun bo'lmasin", code="INVALID_DATES")
        days = (end - start).days + 1
        if days > MAX_RENTAL_DAYS:
            raise BookingInvalid(f"Ijara muddati ko'pi bilan {MAX_RENTAL_DAYS} kun", code="INVALID_DATES")
        if days < listing.min_rental_days:
            raise BookingInvalid(f"Bu konsolni kamida {listing.min_rental_days} kunga olish mumkin",
                                 code="RENTAL_TOO_SHORT")
        if listing.max_rental_days is not None and days > listing.max_rental_days:
            raise BookingInvalid(f"Bu konsolni ko'pi bilan {listing.max_rental_days} kunga olish mumkin",
                                 code="RENTAL_TOO_LONG")
        if fulfillment == Fulfillment.DELIVERY and not listing.delivery_available:
            raise BookingInvalid("Bu e'londa yetkazib berish yo'q", code="FULFILLMENT_NOT_AVAILABLE")
        if fulfillment == Fulfillment.PICKUP and not listing.pickup_available:
            raise BookingInvalid("Bu e'londa olib ketish yo'q", code="FULFILLMENT_NOT_AVAILABLE")

        rental = listing.daily_price * days
        delivery = (listing.delivery_price or 0) if fulfillment == Fulfillment.DELIVERY else 0
        return QuoteOut(days=days, daily_price=listing.daily_price, rental_amount=rental,
                        delivery_fee=delivery, total_amount=rental + delivery,
                        deposit_amount=listing.deposit_amount,
                        cancellation_policy=CancellationTierOut.from_policy(self._policy(), start))

    def _policy(self) -> list[dict]:
        """Bronga yoziladigan nusxa — hozirgi sozlama."""
        return [tier.model_dump() for tier in self.settings.cancellation_policy]

    def _commission(self, rental_amount: int) -> int:
        """Komissiya faqat ijara summasidan (yetkazib berish to'lovi to'liq host'ga — u yetkazadi).

        Butun songa bo'lish (//) va butun so'mga yaxlitlash — pastga, ya'ni host foydasiga.
        """
        raw = rental_amount * self.settings.platform_commission_bps // 10_000
        return raw // 100 * 100

    # ============================================================ yaratish

    async def create(self, renter: User, data: BookingCreateIn) -> Booking:
        listing = await self._bookable_listing(data.listing_id)
        if listing.owner_id == renter.id:
            raise Forbidden("O'z e'loningizni bron qila olmaysiz", code="OWN_LISTING")

        # Renter qatorini qulflaymiz: bir renterning parallel so'rovlari navbat bilan
        # bajariladi va "ko'pi bilan 3 ta kutilayotgan bron" chegarasini aylanib o'tolmaydi.
        # key_share: bildirishnoma yozish (users'ga FK) bu qulfni kutmaydi — cron bilan o'zaro qulflanib qolmaymiz.
        await self.db.execute(select(User.id).where(User.id == renter.id).with_for_update(key_share=True))
        pending = await self.db.scalar(
            select(func.count()).select_from(Booking).where(
                Booking.renter_id == renter.id, Booking.status == B.PENDING_HOST,
                Booking.expires_at > func.now())
        )
        if pending >= self.settings.booking_max_pending_per_renter:
            raise Conflict("Javob kutilayotgan bronlaringiz juda ko'p. Avval ularning natijasini kuting",
                           code="TOO_MANY_PENDING")

        price = self._price(listing, data.start_date, data.end_date, data.fulfillment)
        if price.total_amount != data.expected_total:
            raise Conflict(f"Narx o'zgargan. Yangi summa: {price.total_amount // 100} so'm",
                           code="PRICE_CHANGED")

        # Muddati o'tgan, lekin hali yopilmagan bronlar kunlarni bekorga ushlab turmasin.
        await self._expire_overdue(Booking.listing_id == listing.id)

        now = datetime.now(UTC)
        commission = self._commission(price.rental_amount)
        booking = Booking(
            listing_id=listing.id, renter_id=renter.id, host_id=listing.owner_id,
            status=B.PENDING_HOST, start_date=data.start_date, end_date=data.end_date, days=price.days,
            fulfillment=data.fulfillment, delivery_address=data.delivery_address, renter_note=data.renter_note,
            daily_price=price.daily_price, rental_amount=price.rental_amount, delivery_fee=price.delivery_fee,
            total_amount=price.total_amount, deposit_amount=price.deposit_amount,
            commission_bps=self.settings.platform_commission_bps, commission_amount=commission,
            deposit_status=DepositStatus.REQUIRED if price.deposit_amount else DepositStatus.NOT_REQUIRED,
            host_payout_amount=price.total_amount - commission, cancellation_policy=self._policy(),
            # Host javob berishi kerak: 24 soat ichida, lekin ijara boshlanadigan kun tugaguncha.
            expires_at=min(now + timedelta(hours=self.settings.booking_host_response_hours),
                           end_of_day(data.start_date)),
        )
        self.db.add(booking)
        await self.db.flush()  # booking.id kerak
        # Band bo'lsa — DatesUnavailable (409), va butun tranzaksiya (bron ham) bekor bo'ladi.
        await self.calendar.occupy(listing.id, data.start_date, data.end_date, BlockKind.BOOKING,
                                   booking_id=booking.id)
        self._event(booking, None, B.PENDING_HOST, Party.RENTER, renter.id)
        notify_booking(self.db, booking, B.PENDING_HOST, Party.RENTER)
        await self.db.commit()
        return await self._reload(booking)

    # ============================================================ host javobi

    async def approve(self, host: User, booking_id: uuid.UUID) -> Booking:
        booking = await self._for_action(host, booking_id, as_party=Party.HOST)
        await self._transition(booking, B.HOST_APPROVED, Party.HOST, host.id)
        now = datetime.now(UTC)
        booking.approved_at = now
        booking.expires_at = min(now + timedelta(hours=self.settings.booking_payment_hours),
                                 end_of_day(booking.start_date))
        await self.db.commit()
        return await self._reload(booking)

    async def reject(self, host: User, booking_id: uuid.UUID, reason: str) -> Booking:
        booking = await self._for_action(host, booking_id, as_party=Party.HOST)
        await self._transition(booking, B.REJECTED, Party.HOST, host.id, note=reason)
        booking.rejection_reason = reason
        await self.db.commit()
        return await self._reload(booking)

    # ============================================================ bekor qilish (TZ 9.5)

    async def cancel(self, user: User, booking_id: uuid.UUID, data: CancelIn) -> Booking:
        """Ikkala tomon ham, konsol topshirilguncha. To'lovdan oldin — jarimasiz, keyin — siyosat bo'yicha."""
        booking = await self._for_action(user, booking_id)
        quote = self._cancel_quote(booking, user)
        party = self._party(booking, user)
        if quote.paid:
            if quote.reason_required and not data.reason:
                raise AppError("To'langan bronni bekor qilish sababini yozing", code="REASON_REQUIRED")
            if data.expected_refund is None:
                raise AppError("Qaytariladigan summani tasdiqlang", code="EXPECTED_REFUND_REQUIRED")
            if data.expected_refund != quote.refund_amount:
                raise Conflict(f"Qaytariladigan summa o'zgardi: {quote.refund_amount // 100} so'm",
                               code="REFUND_CHANGED")
            booking.cancelled_by, booking.cancel_reason = party, data.reason
            await self.close_paid(booking, quote.refund_amount, party, user.id, note=data.reason,
                                  notice=f"CANCELLED_BY_{party}")
        else:
            if await self._payment_in_progress(booking):
                raise BookingStatusConflict("To'lov jarayonda. Uni yakunlang yoki Payme sahifasida bekor qiling",
                                            code="PAYMENT_IN_PROGRESS")
            booking.cancelled_by, booking.cancel_reason = party, data.reason
            await self._transition(booking, B.CANCELLED, party, user.id, note=data.reason)
        await self.db.commit()
        return await self._reload(booking)

    async def cancel_quote(self, user: User, booking_id: uuid.UUID) -> CancelQuoteOut:
        return self._cancel_quote(await self.get(user, booking_id), user)

    def _cancel_quote(self, booking: Booking, user: User) -> CancelQuoteOut:
        """Hozir shu odam bekor qilsa nima bo'ladi — ko'rsatish ham, bajarish ham shu hisobdan."""
        if booking.status in WAITING:
            return CancelQuoteOut(paid=False, refund_bps=0, refund_amount=0, kept_amount=0, host_payout_amount=None,
                                  reason_required=False)
        if booking.status != B.PAID:
            raise BookingStatusConflict(f"{booking.status} holatidagi bronni bekor qilib bo'lmaydi")
        by_host = self._party(booking, user) == Party.HOST
        # Host aybi bilan bo'lgan bekor qilishda ijarachi hech narsa yo'qotmaydi.
        bps = FULL if by_host else renter_refund_bps(booking.cancellation_policy, booking.start_date, today())
        result = split(booking, refund_for(booking.total_amount, bps))
        return CancelQuoteOut(paid=True, refund_bps=bps, refund_amount=result.refund,
                              kept_amount=booking.total_amount - result.refund,
                              host_payout_amount=result.payout if by_host else None, reason_required=by_host)

    async def close_paid(self, booking: Booking, refund: int, actor: Party, actor_id: uuid.UUID | None,
                         note: str | None = None, notice: str | None = None) -> None:
        """To'langan bronni yopish: `refund` ijarachiga, qolgani host'ga (komissiya bilan). Commit qilmaydi.

        Pulni platforma o'zi yubormaydi: REFUND_PENDING — "admin qaytarishi kerak" navbati (payments/refunds.py).
        """
        booking.refund_amount = refund
        if refund == 0:
            await self._transition(booking, B.CANCELLED, actor, actor_id, note, notice)
            return
        await ledger.accrue_refund(self.db, booking)
        await self._transition(booking, B.REFUND_PENDING, actor, actor_id, note, notice)
        await notify_admins(self.db, "admin.refund_pending", "Pul qaytarish kerak",
                            f"Bron yopildi: ijarachiga {format_sum(refund)} so'm qaytarilishi kerak.")

    # ============================================================ to'lov

    async def start_payment(self, renter: User, booking_id: uuid.UUID) -> Booking:
        """Renter "To'lash" tugmasini bosdi: HOST_APPROVED → AWAITING_PAYMENT.

        Qayta bosilsa (sahifani yangilasa) — xato emas, o'sha bron qaytadi (idempotent).
        To'lov muddati (expires_at) o'zgarmaydi: u host tasdiqlaganda belgilangan.
        """
        booking = await self._for_action(renter, booking_id)
        if renter.id != booking.renter_id:
            raise Forbidden("To'lovni faqat bron qilgan foydalanuvchi qiladi", code="RENTER_ONLY")
        if booking.status == B.HOST_APPROVED:
            await self._transition(booking, B.AWAITING_PAYMENT, Party.RENTER, renter.id)
            await self.db.commit()
        elif booking.status != B.AWAITING_PAYMENT:
            raise BookingStatusConflict(f"{booking.status} holatidagi bronni to'lab bo'lmaydi")
        return await self._reload(booking)

    async def lock_for_payment(self, booking_id: uuid.UUID) -> Booking | None:
        """Payme so'rovlari uchun: bronni qulflab olish (parallel callback'lar navbat bilan)."""
        return await self.db.scalar(
            select(Booking).where(Booking.id == booking_id)
            .with_for_update(of=Booking).execution_options(populate_existing=True)
        )

    async def mark_paid(self, booking: Booking) -> None:
        """Commit qilmaydi — Payme tranzaksiyasi bilan birga saqlanadi."""
        await self._transition(booking, B.PAID, Party.SYSTEM, None, note="Payme: to'lov o'tdi")
        # Konsol boshlanish kuni oxirigacha topshirilishi kerak, aks holda pul qaytadi (`_close_overdue`).
        # To'lov yarim tundan keyin yakunlangan bo'lsa (boshlanish kuni o'tib ketgan) — shu kun oxirigacha.
        booking.expires_at = end_of_day(max(booking.start_date, today()))

    async def mark_refunded(self, booking: Booking) -> None:
        """Payme butun to'lovni qaytardi (qisman qaytarish Payme protokolida yo'q)."""
        booking.refund_amount = booking.total_amount
        # PAID'dan to'g'ridan-to'g'ri: bron endi yo'q — host konsolni tayyorlab o'tirmasin.
        notice = "PAYME_REFUND" if booking.status == B.PAID else None
        await self._transition(booking, B.REFUNDED, Party.SYSTEM, None, note="Payme: pul qaytarildi", notice=notice)

    async def _payment_in_progress(self, booking: Booking) -> bool:
        return bool(await self.db.scalar(
            select(Payment.id).where(Payment.booking_id == booking.id,
                                     Payment.status == PaymentStatus.PENDING).limit(1)))

    # ============================================================ o'qish

    async def get(self, user: User, booking_id: uuid.UUID) -> Booking:
        await self._expire_overdue(Booking.id == booking_id)
        await self.db.commit()
        booking = await self.db.get(Booking, booking_id, populate_existing=True)
        if booking is None or user.id not in (booking.renter_id, booking.host_id):
            # Begona bron — "topilmadi" (bor-yo'qligi oshkor bo'lmaydi).
            raise BookingNotFound("Bron topilmadi")
        return booking

    async def list_mine(self, user: User, as_party: Party, page: PageParams,
                        status: BookingStatus | None = None) -> tuple[list[Booking], int]:
        own = Booking.host_id == user.id if as_party == Party.HOST else Booking.renter_id == user.id
        await self._expire_overdue(own)
        await self.db.commit()
        query = select(Booking).where(own).order_by(Booking.created_at.desc(), Booking.id)
        if status:
            query = query.where(Booking.status == status)
        total = await self.db.scalar(select(func.count()).select_from(query.order_by(None).subquery()))
        items = await self.db.scalars(
            query.limit(page.limit).offset(page.offset).execution_options(populate_existing=True))
        return list(items), total or 0

    # ============================================================ muddat

    async def expire_all(self) -> int:
        """CLI / cron uchun: barcha muddati o'tgan bronlarni yopish."""
        count = await self._expire_overdue()
        await self.db.commit()
        return count

    async def _expire_overdue(self, *conditions) -> int:
        query: Select = (
            select(Booking)
            .where(Booking.status.in_(TIMED), Booking.expires_at <= func.now(),
                   ~has_pending_payment(), *conditions)
            # SKIP LOCKED: shu payt boshqa so'rov (masalan, host tasdiqlayotgan) qulflagan
            # qatorni kutmasdan o'tkazib yuboramiz — u o'z ishini tugatsin.
            .with_for_update(of=Booking, skip_locked=True)
        )
        closed = 0
        for booking in list(await self.db.scalars(query)):
            booking_id = booking.id
            try:
                # Har bir bron o'z savepoint'ida: bittasidagi buzuq ma'lumot qolganlarini to'xtatib qo'ymasin.
                async with self.db.begin_nested():
                    await self._close_overdue(booking)
                closed += 1
            except AppError:
                logger.exception("Muddati o'tgan bronni yopib bo'lmadi: %s", booking_id)
        return closed

    async def _close_overdue(self, booking: Booking) -> None:
        if booking.status == B.RETURN_PENDING:
            # Host qaytarilgan konsolni belgilangan vaqtda qabul qilmadi va zarar haqida
            # xabar bermadi — jim turish "hammasi joyida" deb hisoblanadi.
            await self._transition(booking, B.COMPLETED, Party.SYSTEM, None,
                                   note="Host javob bermadi — avtomatik yakunlandi")
            booking.completed_at = datetime.now(UTC)
            booking.expires_at = None
            if booking.deposit_status == DepositStatus.HELD:
                # Platforma depozitni ushlamaydi — host uni qaytarishi kerak.
                booking.deposit_status = DepositStatus.RELEASE_PENDING
        elif booking.status == B.PAID:
            # Host topshirish dalolatnomasini to'ldirmadi va "ijarachi kelmadi" ham demadi: ijara bo'lmagan.
            booking.cancelled_by = Party.SYSTEM
            await self.close_paid(booking, booking.total_amount, Party.SYSTEM, None,
                                  note="Konsol boshlanish kunida topshirilmadi", notice="NOT_HANDED_OVER")
        else:
            await self._transition(booking, B.EXPIRED, Party.SYSTEM, None, note="Muddat o'tdi")

    # ============================================================ yordamchilar

    async def _transition(self, booking: Booking, to: BookingStatus, actor: Party,
                          actor_id: uuid.UUID | None, note: str | None = None, notice: str | None = None) -> None:
        """Holat o'zgarishining YAGONA yo'li. `notice` — odatdagidan boshqa bildirishnoma (NOTICES)."""
        if to not in TRANSITIONS.get(booking.status, set()):
            raise BookingStatusConflict(f"{booking.status} → {to} o'tishi mumkin emas")
        self._event(booking, booking.status, to, actor, actor_id, note)
        if booking.status == B.PAID:
            booking.expires_at = None  # topshirish muddati endi ahamiyatsiz
        booking.status = to
        # Bildirishnoma shu tranzaksiyada yoziladi (outbox) — holat o'zgarsa, xabar ham albatta bor.
        notify_booking(self.db, booking, to, actor, notice)
        if to in CLOSING:
            booking.closed_at = booking.closed_at or datetime.now(UTC)  # REFUND_PENDING → REFUNDED: birinchisi qoladi
            booking.expires_at = None
            await self.calendar.release_booking(booking.id)

    def _event(self, booking: Booking, from_status: BookingStatus | None, to: BookingStatus,
               actor: Party, actor_id: uuid.UUID | None, note: str | None = None) -> None:
        self.db.add(BookingEvent(booking_id=booking.id, from_status=from_status, to_status=to,
                                 actor=actor, actor_id=actor_id, note=note[:500] if note else None))

    @staticmethod
    def _party(booking: Booking, user: User) -> Party:
        return Party.HOST if user.id == booking.host_id else Party.RENTER

    async def _for_action(self, user: User, booking_id: uuid.UUID, as_party: Party | None = None) -> Booking:
        """Amal uchun: qatorni qulflash, huquqni va muddatni tekshirish."""
        booking = await self.db.scalar(
            select(Booking).where(Booking.id == booking_id)
            .with_for_update(of=Booking).execution_options(populate_existing=True)
        )
        if booking is None or user.id not in (booking.renter_id, booking.host_id):
            raise BookingNotFound("Bron topilmadi")
        if as_party == Party.HOST and user.id != booking.host_id:
            raise Forbidden("Bu amalni faqat e'lon egasi bajaradi", code="HOST_ONLY")
        if (booking.status in TIMED and booking.expires_at
                and booking.expires_at <= datetime.now(UTC) and not await self._payment_in_progress(booking)):
            # Muddati o'tgan — avval yangi holatni saqlaymiz, keyin xato.
            was = booking.status
            await self._close_overdue(booking)
            await self.db.commit()
            if was == B.RETURN_PENDING:
                raise BookingStatusConflict("Qabul qilish muddati o'tgan, bron avtomatik yakunlangan",
                                            code="BOOKING_AUTO_COMPLETED")
            if was == B.PAID:
                raise BookingStatusConflict("Topshirish muddati o'tgan: bron yopildi, pul ijarachiga qaytariladi",
                                            code="HANDOVER_OVERDUE")
            raise BookingStatusConflict("Bron muddati o'tgan", code="BOOKING_EXPIRED")
        return booking

    # Boshqa modullar (topshirish) uchun ochiq nomlar.
    async def lock_for_action(self, user: User, booking_id: uuid.UUID, as_party: Party | None = None) -> Booking:
        return await self._for_action(user, booking_id, as_party)

    async def transition(self, booking: Booking, to: BookingStatus, actor: Party, actor_id: uuid.UUID | None,
                         note: str | None = None) -> None:
        await self._transition(booking, to, actor, actor_id, note)

    async def reload(self, booking: Booking) -> Booking:
        return await self._reload(booking)

    async def _bookable_listing(self, listing_id: uuid.UUID) -> Listing:
        listing = await self.db.get(Listing, listing_id)
        if listing is None or listing.status != ListingStatus.ACTIVE or not listing.owner.is_active:
            raise NotFound("E'lon topilmadi yoki hozir bron qilib bo'lmaydi", code="LISTING_NOT_FOUND")
        return listing

    async def _reload(self, booking: Booking) -> Booking:
        await self.db.refresh(booking)
        return booking


def live_bookings_exist(listing_id) -> Select:
    """E'lonning "tirik" (yopilmagan va muddati o'tmagan) bronlari bormi — listings moduli uchun."""
    return select(Booking.id).where(
        Booking.listing_id == listing_id,
        Booking.status.in_(LIVE),
        or_(Booking.status.not_in(WAITING), Booking.expires_at > func.now(), has_pending_payment()),
    ).exists()
