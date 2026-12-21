"""Kalendar shakllari."""

import uuid
from datetime import date
from typing import Annotated

from pydantic import BaseModel, ConfigDict, StringConstraints, model_validator

from app.modules.availability.models import BlockKind

MAX_BLOCK_DAYS = 180
MAX_CALENDAR_WINDOW_DAYS = 186  # ~6 oy: frontend bir martada bir necha oyni ko'rsatadi


def days_between(start: date, end: date) -> int:
    """Ikkala chet ham kiradi: 25–27 → 3 kun."""
    return (end - start).days + 1


class BlockIn(BaseModel):
    start_date: date
    end_date: date
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] | None = None

    @model_validator(mode="after")
    def check(self) -> "BlockIn":
        if self.end_date < self.start_date:
            raise ValueError("end_date start_date'dan oldin bo'lmasin")
        if days_between(self.start_date, self.end_date) > MAX_BLOCK_DAYS:
            raise ValueError(f"Bitta blok ko'pi bilan {MAX_BLOCK_DAYS} kun")
        return self


class BlockOut(BaseModel):
    """Host ko'radigan blok: turi va izohi bilan."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    kind: BlockKind
    start_date: date
    end_date: date
    note: str | None


class DateRange(BaseModel):
    start_date: date
    end_date: date


class CalendarOut(BaseModel):
    """Ommaviy kalendar: faqat "band" oraliqlar.

    Nima sababdan band (bron yoki host ta'tili) va izohlar ko'rsatilmaydi —
    bu host'ning shaxsiy ma'lumoti. Renter uchun "bu kunlar bo'sh emas" yetarli.
    """

    from_date: date
    to_date: date
    busy: list[DateRange]
