"""Host'larga pul o'tkazish (TZ 10.4). Egasining qarori D3 (2026-12-25): yakunlangandan 2 kun keyin, kartaga,
minimal summasiz.

Qarz LEDGER'dan olinadi (HOST_PAYABLE qoldig'i), bronlardagi summalardan emas: qisman qaytarish, nizo qarori va
komissiya u yerda allaqachon hisobga olingan.

    UPCOMING ──ijara yakunlandi / bron yopildi──► WAITING ──payout_hold_days──► READY ──admin o'tkazdi──► PAID

Platforma pulni o'zi yubormaydi: admin kartaga o'tkazadi va bu yerda QAYD qiladi (refunds.py bilan bir xil yondashuv).
"""

import uuid
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import Select, and_, case, func, literal, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import today
from app.core.config import get_settings
from app.core.exceptions import AppError, Conflict, NotFound, forbid_own_case
from app.core.pagination import PageParams
from app.modules.audit import service as audit
from app.modules.bookings.models import Booking, BookingStatus
from app.modules.listings.models import Listing
from app.modules.notifications import service as notifications
from app.modules.payments import ledger
from app.modules.payments.models import LedgerAccount, LedgerEntry
from app.modules.payouts.models import Payout, PayoutCard, PayoutItem
from app.modules.payouts.schemas import (
    AdminCardOut,
    AdminPayoutOut,
    DueDetailOut,
    DueHostOut,
    EarningOut,
    EarningsOut,
    PayoutCardIn,
    PayoutCardOut,
    PayoutIn,
    PayoutState,
)
from app.modules.users.models import User

B = BookingStatus
S = PayoutState
# Host'ga tegadigan summa endi o'zgarmaydigan holatlar.
FINAL = [B.COMPLETED, B.CANCELLED, B.REFUND_PENDING, B.REFUNDED]


class PayoutService:
    def __init__(self, session: AsyncSession):
        self.db = session
        self.hold_days = get_settings().payout_hold_days

    # ============================================================ host

    async def earnings(self, host: User) -> EarningsOut:
        e = self._earnings().where(Booking.host_id == host.id).subquery()
        rows = await self.db.execute(select(e.c.state, func.sum(e.c.amount)).group_by(e.c.state))
        totals = {state: int(total) for state, total in rows}
        card = await self.db.get(PayoutCard, host.id)
        return EarningsOut(upcoming=totals.get(S.UPCOMING, 0), waiting=totals.get(S.WAITING, 0),
                           ready=totals.get(S.READY, 0), paid=totals.get(S.PAID, 0), hold_days=self.hold_days,
                           card=PayoutCardOut.model_validate(card) if card else None)

    async def earning_items(self, host: User, page: PageParams) -> tuple[list[EarningOut], int]:
        query = self._earnings().where(Booking.host_id == host.id)
        total = await self.db.scalar(select(func.count()).select_from(query.subquery()))
        rows = await self.db.execute(query.order_by(Booking.start_date.desc(), Booking.id)
                                     .limit(page.limit).offset(page.offset))
        return [_earning(r) for r in rows], total or 0

    async def host_payouts(self, host: User, page: PageParams) -> tuple[list[Payout], int]:
        query = select(Payout).where(Payout.host_id == host.id)
        total = await self.db.scalar(select(func.count()).select_from(query.subquery()))
        rows = await self.db.scalars(query.order_by(Payout.created_at.desc(), Payout.id)
                                     .limit(page.limit).offset(page.offset))
        return list(rows), total or 0

    async def set_card(self, host: User, data: PayoutCardIn, ip: str | None) -> PayoutCard:
        now = datetime.now(UTC)
        await self.db.execute(insert(PayoutCard).values(user_id=host.id, number=data.number, holder=data.holder)
                              .on_conflict_do_update(index_elements=[PayoutCard.user_id],
                                                     set_={"number": data.number, "holder": data.holder,
                                                           "updated_at": now}))
        # Akkaunt o'g'irlangan bo'lsa, birinchi qilinadigan ish — kartani almashtirish: egasi darhol bilsin.
        notifications.add(self.db, host.id, "payout.card_changed", "To'lov kartasi o'zgartirildi",
                          "Agar bu siz bo'lmasangiz, parolingizni almashtiring va bizga yozing.")
        audit.record(self.db, actor_id=host.id, action="payout_card.set", entity_type="user", entity_id=host.id,
                     data={"last4": data.number[-4:]}, ip_address=ip)
        await self.db.commit()
        return await self.db.get(PayoutCard, host.id, populate_existing=True)

    # ============================================================ admin

    async def due(self, page: PageParams) -> tuple[list[DueHostOut], int]:
        """Kimga qancha o'tkazish kerak. Eng uzoq kutgani birinchi."""
        e = self._earnings().subquery()
        query = (
            select(e.c.host_id, User.first_name, User.last_name, func.sum(e.c.amount).label("amount"),
                   func.count().label("bookings"), func.min(e.c.available_at).label("ready_since"),
                   PayoutCard.user_id.is_not(None).label("has_card"))
            .join(User, User.id == e.c.host_id).outerjoin(PayoutCard, PayoutCard.user_id == e.c.host_id)
            .where(e.c.state == S.READY)
            .group_by(e.c.host_id, User.first_name, User.last_name, PayoutCard.user_id)
        )
        total = await self.db.scalar(select(func.count()).select_from(query.subquery()))
        rows = await self.db.execute(query.order_by("ready_since", e.c.host_id).limit(page.limit).offset(page.offset))
        return [DueHostOut(host_id=r.host_id, host_name=f"{r.first_name} {r.last_name}", amount=int(r.amount),
                           bookings=r.bookings, ready_since=r.ready_since, has_card=r.has_card) for r in rows], total or 0

    async def due_total(self) -> int:
        e = self._earnings().subquery()
        return int(await self.db.scalar(select(func.coalesce(func.sum(e.c.amount), 0)).where(e.c.state == S.READY)))

    async def due_detail(self, host_id: uuid.UUID) -> DueDetailOut:
        host = await self._host(host_id)
        items = await self._ready(host_id)
        card = await self.db.get(PayoutCard, host_id)
        return DueDetailOut(host_id=host.id, host_name=f"{host.first_name} {host.last_name}", host_phone=host.phone,
                            amount=sum(i.amount for i in items), items=items,
                            card=AdminCardOut.model_validate(card, from_attributes=True) if card else None)

    async def create(self, admin: User, data: PayoutIn, ip: str | None) -> Payout:
        """Admin host'ning BARCHA tayyor bronlari uchun bitta o'tkazma qildi va uni qayd qilyapti."""
        host = await self._host(data.host_id)
        forbid_own_case(admin.id, host.id, what="to'lov")
        if data.paid_on > today():
            raise AppError("O'tkazma sanasi kelajakda bo'lmasin", code="PAYOUT_DATE_INVALID")
        # Karta qatori — shu host bo'yicha qulf: ikki admin bir vaqtda qayd qilolmaydi, karta ham almashib qolmaydi.
        card = await self.db.scalar(select(PayoutCard).where(PayoutCard.user_id == host.id).with_for_update()
                                    .execution_options(populate_existing=True))
        if card is None:
            raise Conflict("Host hali karta kiritmagan", code="PAYOUT_CARD_MISSING")
        if card.last4 != data.expected_card_last4:
            raise Conflict("Host kartasini o'zgartirgan. Sahifani yangilang", code="PAYOUT_CARD_CHANGED")
        items = await self._ready(host.id)
        amount = sum(i.amount for i in items)
        if amount != data.expected_amount:
            raise Conflict("To'lanadigan summa o'zgargan. Sahifani yangilang", code="PAYOUT_CHANGED")

        payout = Payout(id=uuid.uuid4(), host_id=host.id, amount=amount, card_last4=card.last4,
                        card_holder=card.holder, reference=data.reference, paid_on=data.paid_on,
                        created_by_id=admin.id)
        self.db.add(payout)
        await self.db.flush()
        for item in items:
            self.db.add(PayoutItem(booking_id=item.booking_id, payout_id=payout.id, amount=item.amount))
            ledger.record_payout(self.db, item.booking_id, item.amount, f"Host'ga o'tkazildi: {data.reference}")
        notifications.add(self.db, host.id, "payout.sent", "Pul o'tkazildi",
                          f"Kartangizga {notifications.format_sum(amount)} so'm o'tkazildi.")
        audit.record(self.db, actor_id=admin.id, action="payout.create", entity_type="payout", entity_id=payout.id,
                     data={"host_id": str(host.id), "amount": amount, "reference": data.reference,
                           "bookings": len(items)}, ip_address=ip)
        await self.db.commit()
        await self.db.refresh(payout)
        return payout

    async def history(self, page: PageParams, host_id: uuid.UUID | None) -> tuple[list[AdminPayoutOut], int]:
        query = select(Payout, User).join(User, User.id == Payout.host_id)
        if host_id:
            query = query.where(Payout.host_id == host_id)
        total = await self.db.scalar(select(func.count()).select_from(query.with_only_columns(Payout.id).subquery()))
        rows = await self.db.execute(query.order_by(Payout.created_at.desc(), Payout.id)
                                     .limit(page.limit).offset(page.offset))
        return [admin_payout(p, u) for p, u in rows], total or 0

    async def with_host(self, payout: Payout) -> AdminPayoutOut:
        return admin_payout(payout, await self.db.get(User, payout.host_id))

    # ============================================================ yordamchilar

    async def _host(self, host_id: uuid.UUID) -> User:
        host = await self.db.get(User, host_id)
        if host is None:
            raise NotFound("Foydalanuvchi topilmadi", code="USER_NOT_FOUND")
        return host

    async def _ready(self, host_id: uuid.UUID) -> list[EarningOut]:
        e = self._earnings().where(Booking.host_id == host_id).subquery()
        rows = await self.db.execute(select(e).where(e.c.state == S.READY).order_by(e.c.available_at, e.c.booking_id))
        return [_earning(r) for r in rows]

    def _earnings(self) -> Select:
        """Har bir to'langan bron: host'ga qancha va qaysi bosqichda. Host'ga hech narsa qolmaganlari kirmaydi."""
        owed = (select(LedgerEntry.booking_id, (-func.sum(LedgerEntry.amount)).label("amount"))
                .where(LedgerEntry.account == LedgerAccount.HOST_PAYABLE)
                .group_by(LedgerEntry.booking_id).having(func.sum(LedgerEntry.amount) < 0).subquery())
        final = Booking.status.in_(FINAL)
        available_at = case((final, func.coalesce(Booking.completed_at, Booking.closed_at)
                             + timedelta(days=self.hold_days)))
        state = case((PayoutItem.booking_id.is_not(None), literal(S.PAID.value)),
                     (and_(final, available_at <= func.now()), literal(S.READY.value)),
                     (final, literal(S.WAITING.value)), else_=literal(S.UPCOMING.value))
        return (
            select(Booking.id.label("booking_id"), Booking.host_id, Listing.title.label("listing_title"),
                   Booking.start_date, Booking.end_date,
                   func.coalesce(PayoutItem.amount, owed.c.amount).label("amount"), state.label("state"),
                   available_at.label("available_at"), PayoutItem.payout_id)
            .join(Listing, Listing.id == Booking.listing_id)
            .outerjoin(owed, owed.c.booking_id == Booking.id)
            .outerjoin(PayoutItem, PayoutItem.booking_id == Booking.id)
            .where(or_(owed.c.amount.is_not(None), PayoutItem.booking_id.is_not(None)))
        )


def _earning(row) -> EarningOut:
    return EarningOut(booking_id=row.booking_id, listing_title=row.listing_title, start_date=row.start_date,
                      end_date=row.end_date, amount=int(row.amount), state=row.state, available_at=row.available_at,
                      payout_id=row.payout_id)


def admin_payout(payout: Payout, host: User) -> AdminPayoutOut:
    return AdminPayoutOut(id=payout.id, host_id=payout.host_id, amount=payout.amount, card_last4=payout.card_last4,
                          card_holder=payout.card_holder, reference=payout.reference, paid_on=payout.paid_on,
                          created_at=payout.created_at, host_name=f"{host.first_name} {host.last_name}")


async def hosts_without_card(db: AsyncSession) -> list[uuid.UUID]:
    """Puli tayyor, lekin karta kiritmagan host'lar — eslatma uchun."""
    e = PayoutService(db)._earnings().subquery()
    return list(await db.scalars(select(e.c.host_id).distinct().where(
        e.c.state == S.READY, ~select(PayoutCard.user_id).where(PayoutCard.user_id == e.c.host_id).exists())))


async def remind_cards(db: AsyncSession) -> int:
    """Haftada bir marta: karta bo'lmasa, admin pulni o'tkaza olmaydi. Idempotent (`dedupe_key`)."""
    day: date = today()
    year, week, _ = day.isocalendar()
    rows = [{"id": uuid.uuid4(), "user_id": host_id, "type": "payout.card_needed", "title": "Pulingiz tayyor",
             "body": "Pulni olish uchun \"Daromad\" sahifasida kartangizni kiriting.",
             "booking_id": None, "dedupe_key": f"card:{host_id}:{year}-{week}"}
            for host_id in await hosts_without_card(db)]
    return await notifications.insert_once(db, rows)
