"""Kalendar qoidalari (TZ 8.6).

- Standart holatda barcha kunlar BO'SH. Host faqat yopiq davrlarni belgilaydi.
- O'tgan kunni yopib bo'lmaydi. Kelajakka ko'pi bilan `calendar_horizon_days` kun.
- Bir-biriga tegadigan bloklar mumkin emas. Tekshiruv faqat DB'da:
  PRIMARY KEY (listing_id, day) buzilsa → 409 DATES_UNAVAILABLE.
- BOOKING bloklarini host o'chira olmaydi: ular bron bilan birga boshqariladi (9-bosqich).
- `occupy()` — commit QILMAYDI: bron (9-bosqich) uni o'z tranzaksiyasi ichida chaqiradi.
  Shunda "bron yaratildi, lekin kunlar band qilinmadi" holati bo'lishi mumkin emas.
"""

import uuid
from datetime import date, timedelta

from sqlalchemy import delete, insert, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import today
from app.core.config import get_settings
from app.core.exceptions import AppError, Conflict, NotFound
from app.modules.availability.models import AvailabilityBlock, BlockKind, BusyDay
from app.modules.availability.schemas import MAX_CALENDAR_WINDOW_DAYS, DateRange, days_between
from app.modules.listings.models import Listing, ListingStatus
from app.modules.users.models import User

BUSY_DAYS_PK = "pk_listing_busy_days"


class DatesUnavailable(Conflict):
    code = "DATES_UNAVAILABLE"


class InvalidDates(AppError):
    code = "INVALID_DATES"


def merge_days(days: list[date]) -> list[DateRange]:
    """[25, 26, 27, 30] → [25–27, 30–30]. Kalendar uchun ixcham ko'rinish."""
    ranges: list[DateRange] = []
    for day in sorted(days):
        if ranges and ranges[-1].end_date + timedelta(days=1) == day:
            ranges[-1].end_date = day
        else:
            ranges.append(DateRange(start_date=day, end_date=day))
    return ranges


class AvailabilityService:
    def __init__(self, session: AsyncSession):
        self.db = session
        self.settings = get_settings()

    # ============================================================ ommaviy

    async def public_calendar(self, listing_id: uuid.UUID, from_date: date | None,
                              to_date: date | None) -> tuple[date, date, list[DateRange]]:
        listing = await self.db.get(Listing, listing_id)
        # Katalogdagi qoida bilan bir xil: faol bo'lmagan e'lonning kalendari ham "topilmadi".
        if listing is None or listing.status != ListingStatus.ACTIVE or not listing.owner.is_active:
            raise NotFound("E'lon topilmadi", code="LISTING_NOT_FOUND")
        start = from_date or today()
        end = to_date or start + timedelta(days=89)
        if end < start or days_between(start, end) > MAX_CALENDAR_WINDOW_DAYS:
            raise InvalidDates(f"Oraliq ko'pi bilan {MAX_CALENDAR_WINDOW_DAYS} kun bo'lsin")
        return start, end, merge_days(await self._busy_days(listing_id, start, end))

    # ============================================================ host

    async def list_blocks(self, owner: User, listing_id: uuid.UUID) -> list[AvailabilityBlock]:
        """Hali tugamagan bloklar (o'tganlari kalendarda endi ahamiyatsiz)."""
        await self._own_listing(owner, listing_id)
        rows = await self.db.scalars(
            select(AvailabilityBlock)
            .where(AvailabilityBlock.listing_id == listing_id, AvailabilityBlock.end_date >= today())
            .order_by(AvailabilityBlock.start_date)
        )
        return list(rows)

    async def add_block(self, owner: User, listing_id: uuid.UUID, start: date, end: date,
                        note: str | None) -> AvailabilityBlock:
        listing = await self._own_listing(owner, listing_id)
        if listing.status == ListingStatus.ARCHIVED:
            raise Conflict("O'chirilgan e'lon kalendarini o'zgartirib bo'lmaydi", code="LISTING_STATUS_CONFLICT")
        block = await self.occupy(listing_id, start, end, BlockKind.HOST_BLOCK, note=note)
        await self.db.commit()
        return block

    async def remove_block(self, owner: User, listing_id: uuid.UUID, block_id: uuid.UUID) -> None:
        await self._own_listing(owner, listing_id)
        block = await self.db.scalar(
            select(AvailabilityBlock).where(AvailabilityBlock.id == block_id,
                                            AvailabilityBlock.listing_id == listing_id)
        )
        if block is None:
            raise NotFound("Blok topilmadi", code="BLOCK_NOT_FOUND")
        if block.kind != BlockKind.HOST_BLOCK:
            raise Conflict("Bron egallagan kunlarni bu yerda bo'shatib bo'lmaydi", code="BLOCK_IS_BOOKING")
        # Kunlar ON DELETE CASCADE bilan DB'da o'chadi.
        await self.db.execute(delete(AvailabilityBlock).where(AvailabilityBlock.id == block.id))
        await self.db.commit()

    # ============================================================ boshqa modullar uchun

    async def occupy(self, listing_id: uuid.UUID, start: date, end: date, kind: BlockKind,
                     note: str | None = None, booking_id: uuid.UUID | None = None) -> AvailabilityBlock:
        """Kunlarni band qilish. Commit qilmaydi — chaqiruvchi tranzaksiyasining bir qismi."""
        self._check_window(start, end)
        block = AvailabilityBlock(listing_id=listing_id, kind=kind, start_date=start, end_date=end,
                                  note=note, booking_id=booking_id)
        try:
            # SAVEPOINT: xato bo'lsa, faqat shu qism bekor bo'ladi va tranzaksiya
            # ishlashda davom etadi (konfliktli kunlarni so'rab, aniq xabar berish uchun).
            async with self.db.begin_nested():
                self.db.add(block)
                await self.db.flush()
                await self.db.execute(insert(BusyDay), [
                    {"listing_id": listing_id, "day": start + timedelta(days=i), "block_id": block.id}
                    for i in range(days_between(start, end))
                ])
        except IntegrityError as exc:
            if BUSY_DAYS_PK not in str(exc.orig):
                raise
            busy = merge_days(await self._busy_days(listing_id, start, end))
            text = ", ".join(f"{r.start_date:%d.%m}–{r.end_date:%d.%m}" for r in busy)
            raise DatesUnavailable(f"Bu kunlar band: {text}")
        return block

    async def release_booking(self, booking_id: uuid.UUID) -> None:
        """Bron bekor bo'ldi — uning kunlari yana bo'sh. Commit qilmaydi."""
        await self.db.execute(delete(AvailabilityBlock).where(AvailabilityBlock.booking_id == booking_id))

    async def is_free(self, listing_id: uuid.UUID, start: date, end: date) -> bool:
        return not await self._busy_days(listing_id, start, end)

    # ============================================================ yordamchilar

    async def _busy_days(self, listing_id: uuid.UUID, start: date, end: date) -> list[date]:
        rows = await self.db.scalars(
            select(BusyDay.day).where(BusyDay.listing_id == listing_id, BusyDay.day.between(start, end))
        )
        return list(rows)

    async def _own_listing(self, owner: User, listing_id: uuid.UUID) -> Listing:
        listing = await self.db.scalar(
            select(Listing).where(Listing.id == listing_id, Listing.owner_id == owner.id)
        )
        if listing is None:
            raise NotFound("E'lon topilmadi", code="LISTING_NOT_FOUND")
        return listing

    def _check_window(self, start: date, end: date) -> None:
        now = today()
        if start < now:
            raise InvalidDates("O'tgan kunlarni band qilib bo'lmaydi")
        if end > now + timedelta(days=self.settings.calendar_horizon_days):
            raise InvalidDates(f"Ko'pi bilan {self.settings.calendar_horizon_days} kun oldinga")
