"""Kalendar endpoint'lari (TZ 19.5)."""

import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, status

from app.modules.auth.dependencies import CurrentUser, DbSession, require_roles
from app.modules.availability.schemas import BlockIn, BlockOut, CalendarOut
from app.modules.availability.service import AvailabilityService
from app.modules.users.models import Role

router = APIRouter(tags=["availability"])
host_router = APIRouter(
    prefix="/host/listings/{listing_id}/availability",
    tags=["host"],
    dependencies=[Depends(require_roles(Role.HOST))],
)


def get_availability_service(db: DbSession) -> AvailabilityService:
    return AvailabilityService(db)


Service = Annotated[AvailabilityService, Depends(get_availability_service)]


@router.get("/listings/{listing_id}/availability", response_model=CalendarOut)
async def calendar(listing_id: uuid.UUID, service: Service, from_date: date | None = None,
                   to_date: date | None = None) -> CalendarOut:
    """Band kunlar (standart: bugundan 90 kun). Token shart emas — renter bron qilishdan oldin ko'radi."""
    start, end, busy = await service.public_calendar(listing_id, from_date, to_date)
    return CalendarOut(from_date=start, to_date=end, busy=busy)


@host_router.get("", response_model=list[BlockOut])
async def list_blocks(listing_id: uuid.UUID, user: CurrentUser, service: Service):
    """Host'ning bloklari va bronlar egallagan davrlar (izohlari bilan)."""
    return await service.list_blocks(user, listing_id)


@host_router.post("", response_model=BlockOut, status_code=status.HTTP_201_CREATED)
async def add_block(listing_id: uuid.UUID, data: BlockIn, user: CurrentUser, service: Service):
    """Kunlarni yopish (ta'til, ta'mir). Ikkala sana ham kiradi."""
    return await service.add_block(user, listing_id, data.start_date, data.end_date, data.note)


@host_router.delete("/{block_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_block(listing_id: uuid.UUID, block_id: uuid.UUID, user: CurrentUser, service: Service) -> None:
    """Yopilgan kunlarni qayta ochish."""
    await service.remove_block(user, listing_id, block_id)
