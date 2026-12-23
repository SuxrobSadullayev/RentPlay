"""Nizo endpoint'lari (TZ 2.2 "Nizo ochish", 16.5, 19.10)."""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, Query, Request, UploadFile, status

from app.core.config import get_settings
from app.core.pagination import Page, Pagination
from app.core.storage import Storage, get_storage
from app.modules.auth.dependencies import CurrentUser, DbSession, require_roles
from app.modules.bookings.schemas import BookingOut
from app.modules.disputes.models import DisputeStatus
from app.modules.disputes.schemas import DisputeAdminOut, DisputeCaseOut, DisputeOpenIn, DisputeOut, ResolveIn
from app.modules.disputes.service import DisputeService
from app.modules.handovers.models import HandoverKind
from app.modules.handovers.schemas import HandoverRecordOut
from app.modules.users.models import Role, User

router = APIRouter(tags=["disputes"])
admin_router = APIRouter(prefix="/admin/disputes", tags=["admin"])

Admin = Annotated[User, Depends(require_roles(Role.ADMIN, Role.SUPER_ADMIN))]


def get_dispute_service(db: DbSession, storage: Annotated[Storage, Depends(get_storage)]) -> DisputeService:
    return DisputeService(db, storage)


Service = Annotated[DisputeService, Depends(get_dispute_service)]


def _ip(request: Request) -> str | None:
    return request.client.host if request.client else None


@router.post("/bookings/{booking_id}/disputes", response_model=DisputeOut, status_code=status.HTTP_201_CREATED)
async def open_dispute(booking_id: uuid.UUID, data: DisputeOpenIn, user: CurrentUser, service: Service):
    return DisputeOut.from_dispute(await service.open(user, booking_id, data))


@router.get("/bookings/{booking_id}/dispute", response_model=DisputeOut)
async def booking_dispute(booking_id: uuid.UUID, user: CurrentUser, service: Service):
    return DisputeOut.from_dispute(await service.for_booking(user, booking_id))


@router.post("/disputes/{dispute_id}/evidence", response_model=DisputeOut, status_code=status.HTTP_201_CREATED)
async def add_evidence(
    dispute_id: uuid.UUID, user: CurrentUser, service: Service,
    note: Annotated[str | None, Form(max_length=2000)] = None,
    image: Annotated[UploadFile | None, File()] = None,
):
    """Dalil: izoh va/yoki rasm. Ikkala tomon ham, nizo hal bo'lguncha."""
    raw = await image.read(get_settings().listing_image_max_mb * 1024 * 1024 + 1) if image else None
    note = note.strip() if note and note.strip() else None
    return DisputeOut.from_dispute(await service.add_evidence(user, dispute_id, note, raw))


@admin_router.get("", response_model=Page[DisputeAdminOut])
async def admin_disputes(
    _: Admin, service: Service, page: Pagination, status: Annotated[list[DisputeStatus] | None, Query()] = None,
):
    """`?status=OPEN&status=UNDER_REVIEW` — bir nechta holat (admin navbati: hal qilinmaganlar)."""
    items, total = await service.admin_list(status, page)
    return Page(items=[_admin_out(d) for d in items], total=total, limit=page.limit, offset=page.offset)


@admin_router.get("/{dispute_id}", response_model=DisputeCaseOut)
async def admin_case(dispute_id: uuid.UUID, _: Admin, service: Service):
    dispute, booking, records = await service.admin_case(dispute_id)
    handover = next((r for r in records if r.kind == HandoverKind.HANDOVER), None)
    return DisputeCaseOut(
        dispute=_admin_out(dispute),
        booking=BookingOut.from_booking(booking, booking.host_id),
        handovers=[HandoverRecordOut.from_record(r, booking.listing if r.kind == HandoverKind.HANDOVER else handover)
                   for r in records],
    )


@admin_router.post("/{dispute_id}/take", response_model=DisputeAdminOut)
async def take_dispute(dispute_id: uuid.UUID, admin: Admin, service: Service, request: Request):
    return _admin_out(await service.take(admin, dispute_id, _ip(request)))


@admin_router.post("/{dispute_id}/resolve", response_model=DisputeAdminOut)
async def resolve_dispute(dispute_id: uuid.UUID, data: ResolveIn, admin: Admin, service: Service,
                          request: Request):
    return _admin_out(await service.resolve(admin, dispute_id, data, _ip(request)))


def _admin_out(d) -> DisputeAdminOut:
    return DisputeAdminOut(**DisputeOut.from_dispute(d).model_dump(), assigned_admin_id=d.assigned_admin_id)
