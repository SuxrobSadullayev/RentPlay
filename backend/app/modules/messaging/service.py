"""Chat (TZ 13).

Qoidalar:
- Suhbat bronga bog'langan; faqat uning renter va host'i ko'radi va yozadi. Begona → 404.
- Yozish mumkin: bron "tirik" bo'lsa (so'rovdan nizogacha) va yakunlangandan keyin 14 kun.
  Rad etilgan/bekor qilingan bronning chati faqat o'qish uchun.
- To'lovgacha kontaktlar (telefon, @username, t.me havolalar) yashiriladi — masking.py.
- Spam cheklovi: bitta suhbatda daqiqasiga 20 xabar, kuniga 10 ta rasm.
- Admin chatni faqat sabab ko'rsatib o'qiydi va bu audit log'ga yoziladi (TZ 13).
- Real vaqt: commit'dan KEYIN hub orqali ikki tomonga bildirish (hub.py).
"""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import case, func, or_, select
from sqlalchemy.dialects.postgresql import distinct_on, insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.exceptions import AppError, Conflict, NotFound, TooManyRequests
from app.core.storage import Storage
from app.modules.audit import service as audit
from app.modules.bookings.models import Booking, BookingStatus
from app.modules.bookings.schemas import CONTACTS_VISIBLE
from app.modules.bookings.service import LIVE, BookingService
from app.modules.listings.images import process_image
from app.modules.listings.models import Listing
from app.modules.messaging.hub import hub
from app.modules.messaging.masking import mask_contacts
from app.modules.messaging.models import Conversation, Message, MessageReport
from app.modules.messaging.schemas import ConversationOut, MessageOut, OtherPartyOut
from app.modules.users.models import User


class ConversationNotFound(NotFound):
    code = "CONVERSATION_NOT_FOUND"


class ChatClosed(Conflict):
    code = "CHAT_CLOSED"


class Snapshot:
    """Bitta suhbat haqida ro'yxat/sarlavha uchun kerakli hamma narsa."""

    def __init__(self, conv: Conversation, status: BookingStatus, completed_at: datetime | None, title: str,
                 other: User):
        self.conv, self.status, self.completed_at, self.title, self.other = conv, status, completed_at, title, other


class MessagingService:
    def __init__(self, session: AsyncSession, storage: Storage):
        self.db = session
        self.storage = storage
        self.settings = get_settings()
        self.bookings = BookingService(session)

    # ============================================================ suhbatlar

    async def open(self, user: User, booking_id: uuid.UUID) -> ConversationOut:
        """TZ 19.9 `POST /conversations`: bor bo'lsa — o'shani, bo'lmasa yangisini qaytaradi.

        Ikki tomon bir vaqtda "ochsa" ham bitta suhbat bo'ladi: booking_id UNIQUE va
        ON CONFLICT DO NOTHING (ikkinchi INSERT jimgina hech narsa qilmaydi).
        """
        booking = await self.bookings.get(user, booking_id)  # ishtirokchimi? (aks holda 404)
        await self.db.execute(
            insert(Conversation)
            .values(id=uuid.uuid4(), booking_id=booking.id, renter_id=booking.renter_id, host_id=booking.host_id,
                    renter_last_read_seq=0, host_last_read_seq=0)
            .on_conflict_do_nothing(index_elements=[Conversation.booking_id])
        )
        await self.db.commit()
        conv_id = await self.db.scalar(select(Conversation.id).where(Conversation.booking_id == booking.id))
        return await self.summary(user, conv_id)

    async def list_mine(self, user: User, limit: int, offset: int) -> tuple[list[ConversationOut], int]:
        mine = or_(Conversation.renter_id == user.id, Conversation.host_id == user.id)
        total = await self.db.scalar(select(func.count()).select_from(Conversation).where(mine))
        snapshots = await self._snapshots(
            user, mine, order=(Conversation.last_message_at.desc().nulls_last(), Conversation.created_at.desc()),
            limit=limit, offset=offset,
        )
        return await self._render(user, snapshots), total

    async def summary(self, user: User, conv_id: uuid.UUID) -> ConversationOut:
        await self._participant(user, conv_id)
        snapshots = await self._snapshots(user, Conversation.id == conv_id)
        return (await self._render(user, snapshots))[0]

    # ============================================================ xabarlar

    async def messages(self, user: User, conv_id: uuid.UUID, before: int | None, after: int | None,
                       limit: int) -> tuple[ConversationOut, list[MessageOut], bool]:
        """`before` — eskiroq sahifa (yuqoriga aylantirish), `after` — qayta ulanganda o'tkazib yuborilganlar."""
        conversation = await self.summary(user, conv_id)
        query = select(Message).where(Message.conversation_id == conv_id)
        if after is not None:
            query = query.where(Message.seq > after).order_by(Message.seq.asc())
        else:
            if before is not None:
                query = query.where(Message.seq < before)
            query = query.order_by(Message.seq.desc())
        rows = list(await self.db.scalars(query.limit(limit + 1)))  # +1 — "yana bormi?" bilish uchun
        has_more = len(rows) > limit
        rows = rows[:limit]
        if after is None:
            rows.reverse()
        return conversation, [MessageOut.from_message(m) for m in rows], has_more

    async def send(self, user: User, conv_id: uuid.UUID, body: str) -> MessageOut:
        conv, booking = await self._for_writing(user, conv_id)
        await self._check_rate(user, conv)
        body, masked = self._mask(booking, body)
        return await self._store(user, conv, Message(body=body, was_masked=masked))

    async def send_image(self, user: User, conv_id: uuid.UUID, raw: bytes, caption: str | None) -> MessageOut:
        """TZ 13 "Rasm yuborish (cheklangan)": kuniga 10 ta, e'lon rasmlari kabi qayta ishlanadi."""
        await self._for_writing(user, conv_id)  # qulfsiz tekshiruv — og'ir ishdan oldin
        limit = self.settings.listing_image_max_mb * 1024 * 1024
        if len(raw) > limit:
            raise AppError(f"Rasm {self.settings.listing_image_max_mb} MB dan oshmasin", code="IMAGE_TOO_LARGE",
                           status_code=413)
        image = process_image(raw, self.settings.listing_image_max_side)

        conv, booking = await self._for_writing(user, conv_id)
        await self._check_rate(user, conv)
        sent_today = await self.db.scalar(
            select(func.count()).select_from(Message).where(
                Message.sender_id == user.id, Message.image_key.is_not(None),
                Message.created_at > func.now() - timedelta(days=1))
        )
        if sent_today >= self.settings.chat_images_per_day:
            raise TooManyRequests("Bugun uchun rasm yuborish chegarasiga yetdingiz", code="IMAGE_LIMIT")
        masked = False
        if caption:
            caption, masked = self._mask(booking, caption)

        key = f"chat/{conv.id}/{uuid.uuid4().hex}.webp"
        await self.storage.save(key, image.data, "image/webp")
        try:
            return await self._store(user, conv, Message(body=caption or None, was_masked=masked, image_key=key,
                                                         image_width=image.width, image_height=image.height))
        except BaseException:
            await self.storage.delete(key)
            raise

    async def mark_read(self, user: User, conv_id: uuid.UUID, up_to: int | None) -> int:
        conv = await self._participant(user, conv_id, lock=True)
        last = await self.db.scalar(select(func.max(Message.seq)).where(Message.conversation_id == conv.id)) or 0
        target = last if up_to is None else min(up_to, last)
        field = "renter_last_read_seq" if user.id == conv.renter_id else "host_last_read_seq"
        # Faqat oldinga: eski qurilmadan kelgan "10 gacha o'qidim" "50 gacha"ni bekor qilmasin.
        value = max(getattr(conv, field), target)
        changed = value != getattr(conv, field)
        setattr(conv, field, value)
        await self.db.commit()
        if changed:
            await hub.publish([self._other_id(conv, user)],
                              {"type": "read", "conversation_id": str(conv.id), "seq": value})
        return value

    # ============================================================ shikoyat va admin

    async def report(self, user: User, message_id: uuid.UUID, reason: str) -> None:
        message = await self.db.get(Message, message_id)
        if message is None:
            raise NotFound("Xabar topilmadi", code="MESSAGE_NOT_FOUND")
        try:
            await self._participant(user, message.conversation_id)
        except ConversationNotFound:
            raise NotFound("Xabar topilmadi", code="MESSAGE_NOT_FOUND") from None
        if message.sender_id == user.id:
            raise Conflict("O'z xabaringizga shikoyat qilib bo'lmaydi", code="REPORT_OWN_MESSAGE")
        self.db.add(MessageReport(message_id=message.id, reporter_id=user.id, reason=reason))
        try:
            await self.db.commit()
        except IntegrityError:
            await self.db.rollback()
            raise Conflict("Bu xabarga allaqachon shikoyat qilgansiz", code="ALREADY_REPORTED") from None

    async def admin_read(self, admin: User, conv_id: uuid.UUID, reason: str, ip: str | None) -> list[MessageOut]:
        """TZ 13 "Admin kirishi audit qilinadi": kim, qachon, qaysi chatni, nima sababdan o'qidi."""
        conv = await self.db.get(Conversation, conv_id)
        if conv is None:
            raise ConversationNotFound("Suhbat topilmadi")
        audit.record(self.db, actor_id=admin.id, action="chat.admin_read", entity_type="conversation",
                     entity_id=conv.id, data={"reason": reason, "booking_id": str(conv.booking_id)}, ip_address=ip)
        await self.db.commit()
        rows = await self.db.scalars(select(Message).where(Message.conversation_id == conv.id).order_by(Message.seq))
        return [MessageOut.from_message(m) for m in rows]

    # ============================================================ yordamchilar

    async def _participant(self, user: User, conv_id: uuid.UUID, lock: bool = False) -> Conversation:
        query = select(Conversation).where(Conversation.id == conv_id)
        if lock:
            query = query.with_for_update().execution_options(populate_existing=True)
        conv = await self.db.scalar(query)
        if conv is None or user.id not in (conv.renter_id, conv.host_id):
            raise ConversationNotFound("Suhbat topilmadi")
        return conv

    async def _for_writing(self, user: User, conv_id: uuid.UUID) -> tuple[Conversation, Booking]:
        conv = await self._participant(user, conv_id)
        # BookingService.get muddati o'tgan bronni avval EXPIRED qiladi — eskirgan holatga qarab
        # qaror qilmaymiz. U commit qiladi, shuning uchun suhbatni undan KEYIN qulflaymiz
        # va bron holatini qayta o'qiymiz (qulf ostida — eng yangi holat).
        booking = await self.bookings.get(user, conv.booking_id)
        conv = await self._participant(user, conv_id, lock=True)
        await self.db.refresh(booking)
        if not self._writable(booking.status, booking.completed_at):
            raise ChatClosed("Bu bron yopilgan — chat faqat o'qish uchun")
        return conv, booking

    def _writable(self, status: BookingStatus, completed_at: datetime | None) -> bool:
        if status in LIVE:
            return True
        return (status == BookingStatus.COMPLETED and completed_at is not None
                and completed_at + timedelta(days=self.settings.chat_after_completion_days) > datetime.now(UTC))

    @staticmethod
    def _mask(booking: Booking, text: str) -> tuple[str, bool]:
        if booking.status in CONTACTS_VISIBLE:
            return text, False
        return mask_contacts(text)

    async def _check_rate(self, user: User, conv: Conversation) -> None:
        recent = await self.db.scalar(
            select(func.count()).select_from(Message).where(
                Message.conversation_id == conv.id, Message.sender_id == user.id,
                Message.created_at > func.now() - timedelta(minutes=1))
        )
        if recent >= self.settings.chat_messages_per_minute:
            raise TooManyRequests("Juda ko'p xabar. Bir daqiqadan keyin urinib ko'ring", code="CHAT_RATE_LIMIT")

    async def _store(self, user: User, conv: Conversation, message: Message) -> MessageOut:
        message.conversation_id, message.sender_id = conv.id, user.id
        self.db.add(message)
        await self.db.flush()
        await self.db.refresh(message)  # seq va created_at — bazadan
        conv.last_message_at = message.created_at
        # O'z xabaringiz — o'qilgan.
        if user.id == conv.renter_id:
            conv.renter_last_read_seq = message.seq
        else:
            conv.host_last_read_seq = message.seq
        await self.db.commit()
        out = MessageOut.from_message(message)
        # Commit'dan KEYIN: bildirish kelgan xabar bazada albatta bor.
        await hub.publish([conv.renter_id, conv.host_id],
                          {"type": "message", "message": out.model_dump(mode="json")})
        return out

    @staticmethod
    def _other_id(conv: Conversation, user: User) -> uuid.UUID:
        return conv.host_id if user.id == conv.renter_id else conv.renter_id

    async def _snapshots(self, user: User, where, order=(), limit: int | None = None,
                         offset: int = 0) -> list[Snapshot]:
        other_id = case((Conversation.renter_id == user.id, Conversation.host_id), else_=Conversation.renter_id)
        query = (
            select(Conversation, Booking.status, Booking.completed_at, Listing.title, User)
            .join(Booking, Booking.id == Conversation.booking_id)
            .join(Listing, Listing.id == Booking.listing_id)
            .join(User, User.id == other_id)
            .where(where).order_by(*order).offset(offset)
        )
        if limit is not None:
            query = query.limit(limit)
        return [Snapshot(*row) for row in (await self.db.execute(query)).all()]

    async def _render(self, user: User, snapshots: list[Snapshot]) -> list[ConversationOut]:
        if not snapshots:
            return []
        ids = [s.conv.id for s in snapshots]
        # O'qilmaganlar: boshqa tomonning, mening "o'qidim" raqamimdan keyingi xabarlari.
        # Barcha suhbatlar uchun BITTA so'rov (har suhbatga alohida so'rov emas — N+1 muammosi).
        unread = dict((await self.db.execute(
            select(Message.conversation_id, func.count())
            .join(Conversation, Conversation.id == Message.conversation_id)
            .where(Message.conversation_id.in_(ids), Message.sender_id.is_distinct_from(user.id),
                   Message.seq > self._my_read_column(user))
            .group_by(Message.conversation_id)
        )).all())
        # Har suhbatning oxirgi xabari: DISTINCT ON — Postgres'da "har guruhdan birinchisi".
        last_rows = await self.db.scalars(
            select(Message).where(Message.conversation_id.in_(ids))
            .ext(distinct_on(Message.conversation_id)).order_by(Message.conversation_id, Message.seq.desc())
        )
        last = {m.conversation_id: m for m in last_rows}
        return [
            ConversationOut(
                id=s.conv.id, booking_id=s.conv.booking_id, booking_status=s.status, listing_title=s.title,
                other_party=OtherPartyOut(id=s.other.id, first_name=s.other.first_name),
                last_message=MessageOut.from_message(last[s.conv.id]) if s.conv.id in last else None,
                unread_count=unread.get(s.conv.id, 0), my_last_read_seq=self._my_read(s.conv, user),
                other_last_read_seq=(s.conv.host_last_read_seq if user.id == s.conv.renter_id
                                     else s.conv.renter_last_read_seq),
                can_write=self._writable(s.status, s.completed_at),
            )
            for s in snapshots
        ]

    @staticmethod
    def _my_read_column(user: User):
        return case((Conversation.renter_id == user.id, Conversation.renter_last_read_seq),
                    else_=Conversation.host_last_read_seq)

    @staticmethod
    def _my_read(conv: Conversation, user: User) -> int:
        return conv.renter_last_read_seq if user.id == conv.renter_id else conv.host_last_read_seq
