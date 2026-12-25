"""Nizolar (TZ 11.4, 16.5).

Kim, qachon nizo ochadi (OPEN_RULES):
    PAID                host: ijarachi kelmadi (boshlanish kunidan; kun oxirigacha, keyin pul avtomatik qaytadi)
    READY_FOR_HANDOVER  renter: konsol e'londagidek emas / to'liq emas — "oldim" deyish o'rniga
                        host: dalolatnoma to'ldirilgan, lekin ijarachi kelmadi / tasdiqlamadi / qaytarmayapti
                        (aks holda bron shu holatda qotib qoladi: muddati yo'q, bekor qilib bo'lmaydi)
    ACTIVE              renter: ishlamayapti; host: muddat o'tdi, konsol qaytmayapti
    RETURN_PENDING      host: qaytgan konsolda zarar yoki yetishmovchilik

    ... ──► DISPUTED ──admin qarori──► COMPLETED       (ijara yakunlangan, sharh yozish mumkin)
                                   ├─► REFUND_PENDING  (renter'ga to'liq yoki qisman pul qaytarilishi kerak)
                                   └─► CANCELLED       (faqat "kelmadi": pul qaytmaydi, host'ga o'tadi)

Depozit (host uni olgan bo'lsa): admin "qaytarilsin" (RELEASE_PENDING) yoki
"ushlab qolinsin, N so'm" (CLAIMED) deb qaror qiladi. Platforma pulni o'zi ko'chirmaydi.
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import today
from app.core.config import get_settings
from app.core.exceptions import AppError, Conflict, NotFound, forbid_own_case
from app.core.pagination import PageParams
from app.core.storage import Storage
from app.modules.audit import service as audit
from app.modules.bookings.models import Booking, BookingStatus, DepositStatus, Party
from app.modules.bookings.service import BookingService
from app.modules.disputes.models import (
    DepositDecision,
    Dispute,
    DisputeCategory,
    DisputeEvent,
    DisputeEvidence,
    DisputeStatus,
)
from app.modules.disputes.schemas import DisputeOpenIn, ResolveIn
from app.modules.handovers.models import HandoverRecord
from app.modules.listings.images import process_image
from app.modules.users.models import User

B = BookingStatus
C = DisputeCategory

OPEN_RULES: dict[tuple[BookingStatus, Party], set[DisputeCategory]] = {
    (B.PAID, Party.HOST): {C.RENTER_NO_SHOW},
    (B.READY_FOR_HANDOVER, Party.RENTER): {C.NOT_AS_DESCRIBED, C.MISSING_ITEMS, C.OTHER},
    (B.READY_FOR_HANDOVER, Party.HOST): {C.RENTER_NO_SHOW, C.NOT_RETURNED, C.OTHER},
    (B.ACTIVE, Party.RENTER): {C.NOT_AS_DESCRIBED, C.OTHER},
    (B.ACTIVE, Party.HOST): {C.NOT_RETURNED, C.OTHER},
    (B.RETURN_PENDING, Party.HOST): {C.DAMAGE, C.MISSING_ITEMS, C.OTHER},
}
MAX_EVIDENCE_IMAGES = 10  # har bir tomon uchun


class DisputeNotFound(NotFound):
    code = "DISPUTE_NOT_FOUND"


class DisputeService:
    def __init__(self, session: AsyncSession, storage: Storage):
        self.db = session
        self.storage = storage
        self.settings = get_settings()
        self.bookings = BookingService(session)

    # ============================================================ tomonlar

    async def open(self, user: User, booking_id: uuid.UUID, data: DisputeOpenIn) -> Dispute:
        booking = await self.bookings.lock_for_action(user, booking_id)
        party = Party.RENTER if user.id == booking.renter_id else Party.HOST
        allowed = OPEN_RULES.get((booking.status, party))
        if allowed is None:
            raise Conflict(f"{booking.status} holatida nizo ochib bo'lmaydi", code="DISPUTE_NOT_ALLOWED")
        if data.category not in allowed:
            raise Conflict("Bu holatda bunday nizo turi mumkin emas", code="CATEGORY_NOT_ALLOWED")
        if data.category == C.NOT_RETURNED and today() <= booking.end_date:
            raise Conflict("Ijara muddati hali tugamagan", code="RENTAL_NOT_OVER")
        if data.category == C.RENTER_NO_SHOW:
            if today() < booking.start_date:
                raise Conflict("Ijara hali boshlanmagan", code="RENTAL_NOT_STARTED")
            if data.claimed_amount is not None:  # talab qilinadigan summa — zarar uchun; bu yerda to'lovning o'zi hal bo'ladi
                raise AppError("Bu nizo turida summa ko'rsatilmaydi", code="CLAIM_NOT_ALLOWED")
        if data.claimed_amount is not None and party != Party.HOST:
            raise AppError("Summani faqat host talab qila oladi", code="CLAIM_HOST_ONLY")

        dispute = Dispute(booking_id=booking.id, opened_by=party, opened_by_id=user.id, category=data.category,
                          description=data.description, claimed_amount=data.claimed_amount,
                          events=[DisputeEvent(action="OPENED", actor_id=user.id, note=data.description)])
        self.db.add(dispute)
        was = booking.status
        await self.bookings.transition(booking, B.DISPUTED, party, user.id, note=data.description)
        booking.expires_at = None  # nizo hal bo'lguncha hech narsa avtomatik yopilmaydi
        if was == B.RETURN_PENDING:  # qaytarilgan konsoldagi zarar — bron kartochkasida ham ko'rinsin
            booking.damage_report = data.description[:1000]
        if booking.deposit_status == DepositStatus.HELD:
            booking.deposit_status = DepositStatus.DISPUTED
        await self.db.commit()
        return await self._load(dispute.id)

    async def for_booking(self, user: User, booking_id: uuid.UUID) -> Dispute:
        booking = await self.bookings.get(user, booking_id)
        dispute = await self.db.scalar(select(Dispute).where(Dispute.booking_id == booking.id))
        if dispute is None:
            raise DisputeNotFound("Bu bron bo'yicha nizo yo'q")
        return dispute

    async def add_evidence(self, user: User, dispute_id: uuid.UUID, note: str | None, raw: bytes | None) -> Dispute:
        """TZ 2.3 "Nizolar bo'yicha dalillar taqdim etish" — ikkala tomon ham."""
        if not note and raw is None:
            raise AppError("Izoh yoki rasm yuboring", code="EVIDENCE_EMPTY")
        dispute, party = await self._as_party(user, dispute_id)
        image = None
        if raw is not None:
            if len(raw) > self.settings.listing_image_max_mb * 1024 * 1024:
                raise AppError(f"Rasm {self.settings.listing_image_max_mb} MB dan oshmasin", code="IMAGE_TOO_LARGE",
                               status_code=413)
            image = process_image(raw, self.settings.listing_image_max_side)

        dispute = await self._lock(dispute_id)
        if dispute.status == DisputeStatus.RESOLVED:
            raise Conflict("Nizo hal qilingan — dalil qabul qilinmaydi", code="DISPUTE_CLOSED")
        if image is not None:
            count = await self.db.scalar(select(func.count()).select_from(DisputeEvidence).where(
                DisputeEvidence.dispute_id == dispute.id, DisputeEvidence.party == party,
                DisputeEvidence.image_key.is_not(None)))
            if count >= MAX_EVIDENCE_IMAGES:
                raise Conflict(f"Har bir tomon {MAX_EVIDENCE_IMAGES} tagacha rasm yuklay oladi",
                               code="EVIDENCE_LIMIT")

        key = f"disputes/{dispute.id}/{uuid.uuid4().hex}.webp" if image else None
        if key:
            await self.storage.save(key, image.data, "image/webp")
        try:
            self.db.add(DisputeEvidence(dispute_id=dispute.id, party=party, author_id=user.id, note=note,
                                        image_key=key, image_width=image and image.width,
                                        image_height=image and image.height))
            await self.db.commit()
        except BaseException:
            await self.db.rollback()
            if key:
                await self.storage.delete(key)
            raise
        return await self._load(dispute.id)

    # ============================================================ admin (TZ 16.5)

    async def admin_list(self, statuses: list[DisputeStatus] | None, page: PageParams) -> tuple[list[Dispute], int]:
        where = [Dispute.status.in_(statuses)] if statuses else []
        total = await self.db.scalar(select(func.count()).select_from(Dispute).where(*where))
        # Eng eskisi birinchi: kim oldin kutgan bo'lsa, o'sha oldin ko'riladi.
        rows = await self.db.scalars(select(Dispute).where(*where).order_by(Dispute.created_at, Dispute.id)
                                     .limit(page.limit).offset(page.offset))
        return list(rows), total

    async def admin_case(self, dispute_id: uuid.UUID) -> tuple[Dispute, Booking, list[HandoverRecord]]:
        dispute = await self._load(dispute_id)
        booking = await self.db.get(Booking, dispute.booking_id, populate_existing=True)
        records = list(await self.db.scalars(
            select(HandoverRecord).where(HandoverRecord.booking_id == booking.id).order_by(HandoverRecord.created_at)
        ))
        return dispute, booking, records

    async def take(self, admin: User, dispute_id: uuid.UUID, ip: str | None) -> Dispute:
        """Admin ishni o'z zimmasiga oladi — ikki admin bir ishni parallel hal qilmasin."""
        dispute = await self._lock(dispute_id)
        await self._forbid_party(admin, dispute)
        if dispute.status != DisputeStatus.OPEN:
            raise Conflict("Bu nizo allaqachon ko'rib chiqilmoqda yoki hal qilingan", code="DISPUTE_NOT_OPEN")
        dispute.status, dispute.assigned_admin_id = DisputeStatus.UNDER_REVIEW, admin.id
        self.db.add(DisputeEvent(dispute_id=dispute.id, action="TAKEN", actor_id=admin.id))
        audit.record(self.db, actor_id=admin.id, action="dispute.take", entity_type="dispute",
                     entity_id=dispute.id, ip_address=ip)
        await self.db.commit()
        return await self._load(dispute.id)

    async def resolve(self, admin: User, dispute_id: uuid.UUID, data: ResolveIn, ip: str | None) -> Dispute:
        dispute = await self._lock(dispute_id)
        await self._forbid_party(admin, dispute)
        if dispute.status != DisputeStatus.UNDER_REVIEW:
            raise Conflict("Avval nizoni ko'rib chiqishga oling", code="DISPUTE_NOT_UNDER_REVIEW")
        if dispute.assigned_admin_id != admin.id:
            raise Conflict("Bu nizoni boshqa admin ko'rib chiqyapti", code="DISPUTE_ASSIGNED_TO_OTHER")
        booking = await self.db.scalar(select(Booking).where(Booking.id == dispute.booking_id).with_for_update()
                                       .execution_options(populate_existing=True))
        self._apply_deposit(booking, data)

        now = datetime.now(UTC)
        refund = self._refund(dispute, booking, data)
        note = f"Admin qarori: {data.decision}"
        if refund is None:
            await self.bookings.transition(booking, B.COMPLETED, Party.SYSTEM, admin.id, note=note)
            booking.completed_at = now  # sharh yozish muddati shu paytdan boshlanadi
        else:
            if dispute.category == C.RENTER_NO_SHOW:
                booking.cancelled_by = Party.SYSTEM
            await self.bookings.close_paid(booking, refund, Party.SYSTEM, admin.id, note=note,
                                           notice="DISPUTE_REFUND" if refund else "NO_SHOW")

        dispute.status, dispute.resolution, dispute.decision = DisputeStatus.RESOLVED, data.resolution, data.decision
        dispute.deposit_decision, dispute.awarded_amount = data.deposit_decision, data.awarded_amount
        dispute.resolved_by_id, dispute.resolved_at = admin.id, now
        self.db.add(DisputeEvent(dispute_id=dispute.id, action="RESOLVED", actor_id=admin.id, note=data.decision))
        audit.record(self.db, actor_id=admin.id, action="dispute.resolve", entity_type="dispute",
                     entity_id=dispute.id, ip_address=ip,
                     data={"resolution": data.resolution, "booking_outcome": data.booking_outcome,
                           "deposit_decision": data.deposit_decision, "awarded_amount": data.awarded_amount,
                           "refund_amount": refund})
        await self.db.commit()
        return await self._load(dispute.id)

    # ============================================================ yordamchilar

    @staticmethod
    def _refund(dispute: Dispute, booking: Booking, data: ResolveIn) -> int | None:
        """Qarorga ko'ra ijarachiga qaytadigan summa. None — ijara yakunlangan, to'lov host'niki."""
        # "Kelmadi" — ijara bo'lmagan, COMPLETED (va sharhlar) ma'nosiz. Boshqalarida ijara bo'lgan.
        instead_of_refund = B.CANCELLED if dispute.category == C.RENTER_NO_SHOW else B.COMPLETED
        outcome = B(data.booking_outcome)
        if outcome not in (instead_of_refund, B.REFUND_PENDING):
            raise Conflict("Bu nizo turida bunday yakun mumkin emas", code="OUTCOME_NOT_ALLOWED")
        if outcome == B.REFUND_PENDING:
            if data.refund_amount is None:
                return booking.total_amount
            if data.refund_amount > booking.total_amount:
                raise AppError("Qaytariladigan summa to'lovdan oshmasin", code="INVALID_REFUND_AMOUNT")
            return data.refund_amount
        if data.refund_amount is not None:
            raise AppError("Summa faqat pul qaytarilganda ko'rsatiladi", code="INVALID_REFUND_AMOUNT")
        return 0 if outcome == B.CANCELLED else None

    @staticmethod
    def _apply_deposit(booking: Booking, data: ResolveIn) -> None:
        if booking.deposit_status != DepositStatus.DISPUTED:
            # Host depozitni olmagan (yoki depozit yo'q) — u haqda qaror chiqarib bo'lmaydi.
            if data.deposit_decision is not None or data.awarded_amount is not None:
                raise Conflict("Bu bronda nizoli depozit yo'q", code="NO_DEPOSIT_IN_DISPUTE")
            return
        if data.deposit_decision is None:
            raise AppError("Depozit bo'yicha qaror kerak (RETURN yoki CLAIM)", code="DEPOSIT_DECISION_REQUIRED")
        if data.deposit_decision == DepositDecision.CLAIM:
            if data.awarded_amount is None or data.awarded_amount > booking.deposit_amount:
                raise AppError("Ushlab qolinadigan summa 0 dan katta va depozitdan oshmasligi kerak",
                               code="INVALID_AWARDED_AMOUNT")
            booking.deposit_status = DepositStatus.CLAIMED
        else:
            if data.awarded_amount is not None:
                raise AppError("Depozit to'liq qaytarilsa, summa ko'rsatilmaydi", code="INVALID_AWARDED_AMOUNT")
            booking.deposit_status = DepositStatus.RELEASE_PENDING

    async def _forbid_party(self, admin: User, dispute: Dispute) -> None:
        parties = (await self.db.execute(select(Booking.renter_id, Booking.host_id)
                                         .where(Booking.id == dispute.booking_id))).one()
        forbid_own_case(admin.id, *parties, what="nizo")

    async def _as_party(self, user: User, dispute_id: uuid.UUID) -> tuple[Dispute, Party]:
        dispute = await self.db.get(Dispute, dispute_id)
        booking = await self.db.get(Booking, dispute.booking_id) if dispute else None
        if booking is None or user.id not in (booking.renter_id, booking.host_id):
            raise DisputeNotFound("Nizo topilmadi")
        return dispute, Party.RENTER if user.id == booking.renter_id else Party.HOST

    async def _lock(self, dispute_id: uuid.UUID) -> Dispute:
        dispute = await self.db.scalar(select(Dispute).where(Dispute.id == dispute_id).with_for_update()
                                       .execution_options(populate_existing=True))
        if dispute is None:
            raise DisputeNotFound("Nizo topilmadi")
        return dispute

    async def _load(self, dispute_id: uuid.UUID) -> Dispute:
        dispute = await self.db.scalar(select(Dispute).where(Dispute.id == dispute_id)
                                       .execution_options(populate_existing=True))
        if dispute is None:
            raise DisputeNotFound("Nizo topilmadi")
        return dispute

