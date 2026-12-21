"""Topshirish, qaytarish va depozit qaydlari (TZ 11.3, 11.4, 12).

    PAID ──host: topshirish dalolatnomasi──► READY_FOR_HANDOVER ──renter: tasdiq──► ACTIVE
    ACTIVE ──renter: qaytarish dalolatnomasi──► RETURN_PENDING ──host: qabul──► COMPLETED
                                                    │                └─ 48 soat jim → COMPLETED (avtomatik)
                                                    └─host: zarar──► DISPUTED (13-bosqich)

Depozit (TZ 12): platforma pulni ushlab turmaydi. Biz faqat tomonlar TASDIQLAGAN faktlarni
yozamiz: "host depozitni oldi" (HELD), "qaytardi" (RELEASED), "zarar bor" (DISPUTED).
Platforma himoyasi yo'q joyda "escrow bor" deb aytilmaydi.

Rasmlar: avval fayllar saqlanadi, keyin baza. Baza yiqilsa — saqlangan fayllar o'chiriladi.
"""

import asyncio
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import today
from app.core.config import get_settings
from app.core.exceptions import AppError, Conflict, Forbidden
from app.core.storage import Storage
from app.modules.bookings.models import Booking, BookingStatus, DepositStatus, Party
from app.modules.bookings.service import BookingService, BookingStatusConflict
from app.modules.handovers.models import HandoverKind, HandoverPhoto, HandoverRecord
from app.modules.listings.images import ProcessedImage, process_image
from app.modules.users.models import User

B = BookingStatus


@dataclass
class Checklist:
    controllers_count: int
    has_hdmi_cable: bool
    has_power_cable: bool
    has_charging_cable: bool
    condition_note: str


class HandoverService:
    def __init__(self, session: AsyncSession, storage: Storage):
        self.db = session
        self.storage = storage
        self.settings = get_settings()
        self.bookings = BookingService(session)

    # ============================================================ topshirish (host → renter)

    async def hand_over(self, host: User, booking_id: uuid.UUID, checklist: Checklist,
                        deposit_received: bool, photos: list[bytes]) -> Booking:
        booking = await self._precheck(host, booking_id, Party.HOST, B.PAID)
        # Ertaroq topshirish mumkin emas: ijara boshlanishidan bir kun oldin (kechqurun
        # yetkazib berish uchun) eng erta muddat.
        if today() < booking.start_date - timedelta(days=1):
            raise Conflict("Konsolni ijara boshlanishidan bir kun oldin topshirish mumkin", code="TOO_EARLY")
        images = await self._process(photos)

        booking = await self.bookings.lock_for_action(host, booking_id, as_party=Party.HOST)
        if booking.status != B.PAID:
            raise BookingStatusConflict(f"{booking.status} holatida topshirib bo'lmaydi")
        if deposit_received and booking.deposit_status == DepositStatus.REQUIRED:
            booking.deposit_status = DepositStatus.HELD
        await self._save_record(booking, HandoverKind.HANDOVER, Party.HOST, host, checklist, images,
                                next_status=B.READY_FOR_HANDOVER)
        return await self.bookings.reload(booking)

    async def confirm_handover(self, renter: User, booking_id: uuid.UUID) -> Booking:
        """TZ 19.6 `start`: renter konsolni oldi va dalolatnomaga rozi — ijara boshlandi."""
        booking = await self.bookings.lock_for_action(renter, booking_id)
        self._require_party(booking, renter, Party.RENTER)
        if booking.status != B.READY_FOR_HANDOVER:
            raise BookingStatusConflict(f"{booking.status} holatida tasdiqlab bo'lmaydi")
        record = await self._record(booking.id, HandoverKind.HANDOVER)
        record.confirmed_by_id, record.confirmed_at = renter.id, datetime.now(UTC)
        await self.bookings.transition(booking, B.ACTIVE, Party.RENTER, renter.id)
        booking.handed_over_at = record.confirmed_at
        await self.db.commit()
        return await self.bookings.reload(booking)

    # ============================================================ qaytarish (renter → host)

    async def return_console(self, renter: User, booking_id: uuid.UUID, checklist: Checklist,
                             photos: list[bytes]) -> Booking:
        await self._precheck(renter, booking_id, Party.RENTER, B.ACTIVE)
        images = await self._process(photos)

        booking = await self.bookings.lock_for_action(renter, booking_id)
        if booking.status != B.ACTIVE:
            raise BookingStatusConflict(f"{booking.status} holatida qaytarib bo'lmaydi")
        now = datetime.now(UTC)
        booking.late_days = max(0, (today() - booking.end_date).days)
        booking.returned_at = now
        # Host shu muddatda qabul qilmasa — avtomatik yakunlanadi (bookings.service).
        booking.expires_at = now + timedelta(hours=self.settings.return_confirm_hours)
        await self._save_record(booking, HandoverKind.RETURN, Party.RENTER, renter, checklist, images,
                                next_status=B.RETURN_PENDING, late_days=booking.late_days)
        return await self.bookings.reload(booking)

    async def complete(self, host: User, booking_id: uuid.UUID, deposit_returned: bool) -> Booking:
        """TZ 19.6 `complete`: host konsolni qabul qildi, hammasi joyida."""
        booking = await self.bookings.lock_for_action(host, booking_id, as_party=Party.HOST)
        if booking.status != B.RETURN_PENDING:
            raise BookingStatusConflict(f"{booking.status} holatida yakunlab bo'lmaydi")
        record = await self._record(booking.id, HandoverKind.RETURN)
        record.confirmed_by_id, record.confirmed_at = host.id, datetime.now(UTC)
        await self.bookings.transition(booking, B.COMPLETED, Party.HOST, host.id)
        booking.completed_at = record.confirmed_at
        booking.expires_at = None
        if booking.deposit_status == DepositStatus.HELD:
            booking.deposit_status = DepositStatus.RELEASED if deposit_returned else DepositStatus.RELEASE_PENDING
        await self.db.commit()
        return await self.bookings.reload(booking)

    async def report_damage(self, host: User, booking_id: uuid.UUID, description: str) -> Booking:
        """Host zarar yoki yetishmovchilik topdi → nizo (TZ 11.4). Tafsilotlar — 13-bosqichda."""
        booking = await self.bookings.lock_for_action(host, booking_id, as_party=Party.HOST)
        if booking.status != B.RETURN_PENDING:
            raise BookingStatusConflict(f"{booking.status} holatida zarar haqida xabar berib bo'lmaydi")
        await self.bookings.transition(booking, B.DISPUTED, Party.HOST, host.id, note=description)
        booking.damage_report = description
        booking.expires_at = None  # nizo hal bo'lguncha avtomatik yakunlanmaydi
        if booking.deposit_status == DepositStatus.HELD:
            booking.deposit_status = DepositStatus.DISPUTED
        await self.db.commit()
        return await self.bookings.reload(booking)

    # ============================================================ o'qish

    async def records(self, user: User, booking_id: uuid.UUID) -> tuple[Booking, list[HandoverRecord]]:
        booking = await self.bookings.get(user, booking_id)  # faqat ishtirokchilar
        rows = await self.db.scalars(
            select(HandoverRecord).where(HandoverRecord.booking_id == booking.id).order_by(HandoverRecord.created_at)
        )
        return booking, list(rows)

    # ============================================================ yordamchilar

    async def _precheck(self, user: User, booking_id: uuid.UUID, party: Party, status: BookingStatus) -> Booking:
        """Arzon tekshiruvlar — rasmlarni qayta ishlashdan (og'ir ish) OLDIN, qulfsiz."""
        booking = await self.bookings.get(user, booking_id)
        self._require_party(booking, user, party)
        if booking.status != status:
            raise BookingStatusConflict(f"{booking.status} holatida bu amalni bajarib bo'lmaydi")
        return booking

    @staticmethod
    def _require_party(booking: Booking, user: User, party: Party) -> None:
        expected = booking.host_id if party == Party.HOST else booking.renter_id
        if user.id != expected:
            who = "e'lon egasi" if party == Party.HOST else "ijarachi"
            raise Forbidden(f"Bu amalni faqat {who} bajaradi", code=f"{party}_ONLY")

    async def _process(self, photos: list[bytes]) -> list[ProcessedImage]:
        low, high = self.settings.handover_min_photos, self.settings.handover_max_photos
        if not low <= len(photos) <= high:
            raise AppError(f"{low} tadan {high} tagacha rasm yuklang (konsol, joystick, kabellar)",
                           code="PHOTOS_REQUIRED")
        limit = self.settings.listing_image_max_mb * 1024 * 1024
        if any(len(p) > limit for p in photos):
            raise AppError(f"Har bir rasm {self.settings.listing_image_max_mb} MB dan oshmasin",
                           code="IMAGE_TOO_LARGE", status_code=413)
        side = self.settings.listing_image_max_side
        # Rasmlar parallel qayta ishlanadi (har biri alohida thread'da).
        return list(await asyncio.gather(*(asyncio.to_thread(process_image, p, side) for p in photos)))

    async def _save_record(self, booking: Booking, kind: HandoverKind, party: Party, user: User,
                           checklist: Checklist, images: list[ProcessedImage], next_status: BookingStatus,
                           late_days: int = 0) -> None:
        keys = [f"handovers/{booking.id}/{uuid.uuid4().hex}.webp" for _ in images]
        saved: list[str] = []
        try:
            for key, image in zip(keys, images):
                await self.storage.save(key, image.data, "image/webp")
                saved.append(key)
            record = HandoverRecord(
                booking_id=booking.id, kind=kind, created_by=party, created_by_id=user.id,
                late_days=late_days, **vars(checklist),
                photos=[HandoverPhoto(storage_key=k, width=i.width, height=i.height, sort_order=n)
                        for n, (k, i) in enumerate(zip(keys, images))],
            )
            self.db.add(record)
            await self.bookings.transition(booking, next_status, party, user.id)
            await self.db.commit()
        except BaseException:
            await self.db.rollback()
            for key in saved:
                await self.storage.delete(key)
            raise

    async def _record(self, booking_id: uuid.UUID, kind: HandoverKind) -> HandoverRecord:
        record = await self.db.scalar(
            select(HandoverRecord).where(HandoverRecord.booking_id == booking_id, HandoverRecord.kind == kind)
        )
        if record is None:  # holatlar mashinasi buni imkonsiz qiladi, lekin baribir
            raise Conflict("Dalolatnoma topilmadi", code="HANDOVER_RECORD_MISSING")
        return record
