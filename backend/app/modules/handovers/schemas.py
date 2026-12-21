"""Dalolatnoma shakllari."""

import uuid
from datetime import datetime

from pydantic import BaseModel

from app.core.storage import get_storage
from app.modules.bookings.models import Party
from app.modules.handovers.models import HandoverKind, HandoverRecord

CHECKLIST = {
    "controllers_count": "Joystick soni",
    "has_hdmi_cable": "HDMI kabel",
    "has_power_cable": "Quvvat kabeli",
    "has_charging_cable": "Zaryadlash kabeli",
}


def differences(record, reference) -> list[str]:
    """Komplektatsiyani solishtirish: topshirish ↔ e'lon, qaytarish ↔ topshirish.

    Masalan: ["Joystick soni: kutilgan 2, amalda 1"]. Host va renter (va keyin nizoda
    admin) nima yetishmayotganini darrov ko'radi.
    """
    result = []
    for field, label in CHECKLIST.items():
        expected, actual = getattr(reference, field), getattr(record, field)
        if expected != actual:
            fmt = (lambda v: "bor" if v else "yo'q") if isinstance(expected, bool) else str
            result.append(f"{label}: kutilgan {fmt(expected)}, amalda {fmt(actual)}")
    return result


class PhotoOut(BaseModel):
    url: str
    width: int
    height: int


class HandoverRecordOut(BaseModel):
    id: uuid.UUID
    kind: HandoverKind
    created_by: Party
    controllers_count: int
    has_hdmi_cable: bool
    has_power_cable: bool
    has_charging_cable: bool
    condition_note: str
    late_days: int
    confirmed_at: datetime | None
    photos: list[PhotoOut]
    differences: list[str]
    created_at: datetime

    @classmethod
    def from_record(cls, r: HandoverRecord, reference) -> "HandoverRecordOut":
        storage = get_storage()
        return cls(
            id=r.id, kind=r.kind, created_by=r.created_by, controllers_count=r.controllers_count,
            has_hdmi_cable=r.has_hdmi_cable, has_power_cable=r.has_power_cable,
            has_charging_cable=r.has_charging_cable, condition_note=r.condition_note, late_days=r.late_days,
            confirmed_at=r.confirmed_at,
            photos=[PhotoOut(url=storage.url(p.storage_key), width=p.width, height=p.height) for p in r.photos],
            differences=differences(r, reference) if reference is not None else [],
            created_at=r.created_at,
        )
