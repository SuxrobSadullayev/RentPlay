"""Topshirish va qaytarish endpoint'lari (TZ 11.3, 11.4, 19.6 `start` / `complete`)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, UploadFile
from pydantic import BaseModel, Field

from app.core.config import get_settings
from app.core.storage import Storage, get_storage
from app.modules.auth.dependencies import CurrentUser, DbSession
from app.modules.bookings.schemas import BookingOut
from app.modules.disputes.models import DisputeCategory
from app.modules.disputes.schemas import DisputeOpenIn
from app.modules.disputes.service import DisputeService
from app.modules.handovers.models import HandoverKind
from app.modules.handovers.schemas import HandoverRecordOut
from app.modules.handovers.service import Checklist, HandoverService

router = APIRouter(prefix="/bookings", tags=["handover"])


def get_handover_service(db: DbSession, storage: Annotated[Storage, Depends(get_storage)]) -> HandoverService:
    return HandoverService(db, storage)


Service = Annotated[HandoverService, Depends(get_handover_service)]

# Multipart formadagi maydonlar (rasm bilan birga JSON yuborib bo'lmaydi).
Controllers = Annotated[int, Form(ge=0, le=8)]
Note = Annotated[str, Form(min_length=3, max_length=1000, description="Tashqi holat: tirnalish, nuqson va h.k.")]
Photos = Annotated[list[UploadFile], File(description="Konsol, joystick, kabellar (2–8 ta)")]


async def _read(photos: list[UploadFile]) -> list[bytes]:
    limit = get_settings().listing_image_max_mb * 1024 * 1024
    return [await p.read(limit + 1) for p in photos]  # +1 bayt — "katta"ligini bilish uchun yetarli


@router.post("/{booking_id}/handover", response_model=BookingOut)
async def hand_over(
    booking_id: uuid.UUID, user: CurrentUser, service: Service, photos: Photos,
    controllers_count: Controllers, condition_note: Note,
    has_hdmi_cable: Annotated[bool, Form()], has_power_cable: Annotated[bool, Form()],
    has_charging_cable: Annotated[bool, Form()],
    deposit_received: Annotated[bool, Form(description="Depozitni renter'dan oldingizmi?")] = False,
):
    """Host konsolni topshiradi: rasm + komplektatsiya. Renter tasdiqlashi kerak (`/start`)."""
    checklist = Checklist(controllers_count, has_hdmi_cable, has_power_cable, has_charging_cable, condition_note)
    booking = await service.hand_over(user, booking_id, checklist, deposit_received, await _read(photos))
    return BookingOut.from_booking(booking, user.id)


@router.post("/{booking_id}/start", response_model=BookingOut)
async def confirm_handover(booking_id: uuid.UUID, user: CurrentUser, service: Service):
    """Renter: "Konsolni oldim, dalolatnomaga roziman" — ijara boshlandi."""
    return BookingOut.from_booking(await service.confirm_handover(user, booking_id), user.id)


@router.post("/{booking_id}/return", response_model=BookingOut)
async def return_console(
    booking_id: uuid.UUID, user: CurrentUser, service: Service, photos: Photos,
    controllers_count: Controllers, condition_note: Note,
    has_hdmi_cable: Annotated[bool, Form()], has_power_cable: Annotated[bool, Form()],
    has_charging_cable: Annotated[bool, Form()],
):
    """Renter konsolni qaytaradi: rasm + komplektatsiya. Host qabul qiladi yoki zarar haqida xabar beradi."""
    checklist = Checklist(controllers_count, has_hdmi_cable, has_power_cable, has_charging_cable, condition_note)
    booking = await service.return_console(user, booking_id, checklist, await _read(photos))
    return BookingOut.from_booking(booking, user.id)


class CompleteIn(BaseModel):
    deposit_returned: bool = Field(True, description="Depozitni renter'ga qaytardingizmi?")


@router.post("/{booking_id}/complete", response_model=BookingOut)
async def complete(booking_id: uuid.UUID, user: CurrentUser, service: Service, data: CompleteIn | None = None):
    """Host: konsol qaytdi, hammasi joyida — bron yakunlandi."""
    deposit_returned = data.deposit_returned if data else True
    return BookingOut.from_booking(await service.complete(user, booking_id, deposit_returned), user.id)


class DamageIn(BaseModel):
    description: str = Field(min_length=10, max_length=1000)


@router.post("/{booking_id}/report-damage", response_model=BookingOut)
async def report_damage(booking_id: uuid.UUID, data: DamageIn, user: CurrentUser, db: DbSession,
                        storage: Annotated[Storage, Depends(get_storage)]):
    """Host: qaytgan konsolda zarar → nizo. `POST /bookings/{id}/disputes` ning qisqa yo'li (DAMAGE)."""
    service = DisputeService(db, storage)
    await service.open(user, booking_id, DisputeOpenIn(category=DisputeCategory.DAMAGE, description=data.description))
    return BookingOut.from_booking(await service.bookings.get(user, booking_id), user.id)


@router.get("/{booking_id}/handovers", response_model=list[HandoverRecordOut])
async def handover_records(booking_id: uuid.UUID, user: CurrentUser, service: Service):
    """Dalolatnomalar. Topshirish e'lon bilan, qaytarish — topshirish bilan solishtiriladi."""
    booking, records = await service.records(user, booking_id)
    handover = next((r for r in records if r.kind == HandoverKind.HANDOVER), None)
    return [HandoverRecordOut.from_record(r, booking.listing if r.kind == HandoverKind.HANDOVER else handover)
            for r in records]
