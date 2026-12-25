"""Bildirishnomalar (TZ 15).

Qayerdan keladi:
1. Bron holati o'zgarganda — `BookingService._transition()` va `create()` `notify_booking()` ni
   chaqiradi. Holat faqat shu yerdan o'zgargani uchun HECH BIR hodisa e'tibordan chetda qolmaydi.
2. Eslatmalar ("ertaga ijara boshlanadi", "bugun qaytarish kuni", "kechikdingiz") —
   `send_reminders()`, cron orqali (`python -m app.cli tick`).
3. Tizim ogohlantirishlari adminlarga (`notify_admins()`): masalan, kunlik SMS chegarasi tugadi.

Amalni bajargan odamga bildirishnoma yuborilmaydi: renter bekor qilsa, xabar faqat host'ga boradi.

Real vaqt: tranzaksiya COMMIT bo'lgandan keyin WebSocket orqali push (`_push_after_commit`).
Rollback bo'lsa — hech narsa yuborilmaydi (bazada yo'q narsa haqida xabar bermaymiz).
"""

import asyncio
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import event, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Session

from app.core.clock import today
from app.core.exceptions import NotFound
from app.core.pagination import PageParams
from app.modules.bookings.models import Booking, BookingStatus, Party
from app.modules.messaging.hub import hub
from app.modules.notifications.models import Notification
from app.modules.users.models import Role, User, UserRole, UserStatus

B = BookingStatus
R, H = Party.RENTER, Party.HOST

# Holat → (kimga, sarlavha, matn). {dates} — ijara sanalari.
TEMPLATES: dict[BookingStatus, list[tuple[Party, str, str]]] = {
    B.PENDING_HOST: [(H, "Yangi bron so'rovi", "{dates} uchun so'rov. 24 soat ichida javob bering.")],
    B.HOST_APPROVED: [(R, "Bron tasdiqlandi", "{dates}: host rozi. To'lovni amalga oshiring.")],
    B.REJECTED: [(R, "Bron rad etildi", "{dates}: host so'rovni rad etdi.")],
    B.CANCELLED: [(R, "Bron bekor qilindi", "{dates} broni bekor qilindi."),
                  (H, "Bron bekor qilindi", "{dates} broni bekor qilindi.")],
    B.EXPIRED: [(R, "Bron muddati o'tdi", "{dates}: javob yoki to'lov o'z vaqtida bo'lmadi."),
                (H, "Bron muddati o'tdi", "{dates}: javob yoki to'lov o'z vaqtida bo'lmadi.")],
    B.PAID: [(R, "To'lov amalga oshdi", "{dates} broni to'landi. Endi host kontaktlari ochiq."),
             (H, "Bron to'landi", "{dates} broni to'landi. Konsolni topshirishga tayyorlaning.")],
    B.PAYMENT_FAILED: [(R, "To'lov xatosi", "{dates}: to'lov amalga oshmadi.")],
    B.READY_FOR_HANDOVER: [(R, "Konsol topshirildi", "Dalolatnomani tekshirib, qabul qilganingizni tasdiqlang.")],
    B.ACTIVE: [(H, "Ijara boshlandi", "Renter konsolni qabul qildi ({dates}).")],
    B.RETURN_PENDING: [(H, "Konsol qaytarildi", "48 soat ichida tekshirib, qabul qiling.")],
    B.COMPLETED: [(R, "Ijara yakunlandi", "Rahmat! Sharh qoldiring — bu boshqalarga yordam beradi."),
                  (H, "Ijara yakunlandi", "Rahmat! Ijarachi haqida sharh qoldiring.")],
    B.DISPUTED: [(R, "Nizo ochildi", "{dates} broni bo'yicha nizo ochildi. Dalillaringizni yuklang."),
                 (H, "Nizo ochildi", "{dates} broni bo'yicha nizo ochildi. Dalillaringizni yuklang.")],
    B.REFUND_PENDING: [(R, "Pul qaytariladi", "Nizo qarori: to'lov sizga qaytarilishi kerak.")],
    B.REFUNDED: [(R, "Pul qaytarildi", "{dates} broni uchun to'lov qaytarildi.")],
}

PUSH_KEY = "pending_notifications"


def notify_booking(db: AsyncSession, booking: Booking, status: BookingStatus, actor: Party) -> None:
    """Commit qilmaydi — chaqiruvchining tranzaksiyasiga qo'shiladi."""
    dates = f"{booking.start_date:%d.%m}–{booking.end_date:%d.%m}"
    for party, title, body in TEMPLATES.get(status, []):
        if party == actor:
            continue
        user_id = booking.renter_id if party == R else booking.host_id
        add(db, user_id, f"booking.{status}", title, body.format(dates=dates), booking.id)


def add(db: AsyncSession, user_id: uuid.UUID, type_: str, title: str, body: str,
        booking_id: uuid.UUID | None = None) -> None:
    n = Notification(id=uuid.uuid4(), user_id=user_id, type=type_, title=title, body=body, booking_id=booking_id)
    db.add(n)
    db.sync_session.info.setdefault(PUSH_KEY, []).append(_payload(n))


async def notify_admins(db: AsyncSession, type_: str, title: str, body: str) -> None:
    """Barcha faol adminlarga (sayt + Telegram bot). Commit qilmaydi."""
    admin_ids = await db.scalars(
        select(User.id).where(
            User.status == UserStatus.ACTIVE,
            User.roles.any(UserRole.role.in_([Role.ADMIN, Role.SUPER_ADMIN])),  # ikkala roli bor admin — bir marta
        )
    )
    for user_id in admin_ids:
        add(db, user_id, type_, title, body)


def _payload(n: Notification) -> tuple[uuid.UUID, dict]:
    return n.user_id, {"type": "notification", "notification": {
        "id": str(n.id), "type": n.type, "title": n.title, "body": n.body,
        "booking_id": str(n.booking_id) if n.booking_id else None}}


@event.listens_for(Session, "after_commit")
def _push_after_commit(session: Session) -> None:
    pending = session.info.pop(PUSH_KEY, None)
    if not pending:
        return
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:  # CLI kabi sinxron kontekst — WebSocket yo'q
        return
    for user_id, payload in pending:
        loop.create_task(hub.publish([user_id], payload))


@event.listens_for(Session, "after_rollback")
def _drop_on_rollback(session: Session) -> None:
    session.info.pop(PUSH_KEY, None)


# ================================================================ eslatmalar (cron)

async def send_reminders(db: AsyncSession) -> int:
    """Idempotent: `dedupe_key` UNIQUE + ON CONFLICT DO NOTHING — cron necha marta ishlasa ham bir marta."""
    day = today()
    rows: list[dict] = []
    starting = await db.scalars(select(Booking).where(
        Booking.status.in_([B.PAID, B.READY_FOR_HANDOVER]), Booking.start_date == day + timedelta(days=1)))
    for b in starting:
        for party, user_id in ((R, b.renter_id), (H, b.host_id)):
            rows.append(_reminder(user_id, b, "reminder.start", "Ertaga ijara boshlanadi",
                                  "Topshirish vaqti va joyini chatda kelishib oling.", f"start:{b.id}:{party}"))
    active = await db.scalars(select(Booking).where(Booking.status == B.ACTIVE, Booking.end_date <= day))
    for b in active:
        if b.end_date == day:
            rows.append(_reminder(b.renter_id, b, "reminder.return", "Bugun qaytarish kuni",
                                  "Konsolni qaytarib, dalolatnomani to'ldiring.", f"return:{b.id}"))
        else:
            late = (day - b.end_date).days
            rows.append(_reminder(b.renter_id, b, "reminder.late", "Qaytarish kechikdi",
                                  f"Konsol {late} kun kechikmoqda. Iltimos, tezroq qaytaring.", f"late:{b.id}:{day}"))
    if not rows:
        return 0
    result = await db.execute(insert(Notification).values(rows)
                              .on_conflict_do_nothing(index_elements=[Notification.dedupe_key])
                              .returning(Notification.id))
    created = len(result.all())
    await db.commit()
    return created


def _reminder(user_id, booking: Booking, type_: str, title: str, body: str, key: str) -> dict:
    return {"id": uuid.uuid4(), "user_id": user_id, "type": type_, "title": title, "body": body,
            "booking_id": booking.id, "dedupe_key": key}


# ================================================================ foydalanuvchi uchun

class NotificationService:
    def __init__(self, session: AsyncSession):
        self.db = session

    async def list(self, user: User, unread_only: bool, page: PageParams) -> tuple[list[Notification], int, int]:
        mine = Notification.user_id == user.id
        where = [mine, Notification.read_at.is_(None)] if unread_only else [mine]
        total = await self.db.scalar(select(func.count()).select_from(Notification).where(*where))
        unread = await self.db.scalar(select(func.count()).select_from(Notification)
                                      .where(mine, Notification.read_at.is_(None)))
        rows = await self.db.scalars(select(Notification).where(*where)
                                     .order_by(Notification.created_at.desc(), Notification.id)
                                     .limit(page.limit).offset(page.offset))
        return list(rows), total, unread

    async def mark_read(self, user: User, notification_id: uuid.UUID) -> None:
        result = await self.db.execute(
            update(Notification)
            .where(Notification.id == notification_id, Notification.user_id == user.id)
            .values(read_at=func.coalesce(Notification.read_at, datetime.now(UTC)))
        )
        if result.rowcount == 0:  # yo'q yoki begona — farqi oshkor qilinmaydi
            raise NotFound("Bildirishnoma topilmadi", code="NOTIFICATION_NOT_FOUND")
        await self.db.commit()

    async def mark_all_read(self, user: User) -> int:
        result = await self.db.execute(
            update(Notification).where(Notification.user_id == user.id, Notification.read_at.is_(None))
            .values(read_at=datetime.now(UTC))
        )
        await self.db.commit()
        return result.rowcount
