"""Bildirishnoma endpoint'lari. Real vaqtda ular chat WebSocket'i orqali ham keladi ({"type": "notification"})."""

import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel

from app.core.pagination import Pagination
from app.modules.auth.dependencies import CurrentUser, DbSession
from app.modules.notifications.service import NotificationService

router = APIRouter(prefix="/notifications", tags=["notifications"])


def get_notification_service(db: DbSession) -> NotificationService:
    return NotificationService(db)


Service = Annotated[NotificationService, Depends(get_notification_service)]


class NotificationOut(BaseModel):
    model_config = {"from_attributes": True}

    id: uuid.UUID
    type: str
    title: str
    body: str
    booking_id: uuid.UUID | None
    read_at: datetime | None
    created_at: datetime


class NotificationsPage(BaseModel):
    items: list[NotificationOut]
    total: int
    unread_count: int  # qo'ng'iroqcha ustidagi raqam
    limit: int
    offset: int


@router.get("", response_model=NotificationsPage)
async def my_notifications(user: CurrentUser, service: Service, page: Pagination, unread_only: bool = False):
    items, total, unread = await service.list(user, unread_only, page)
    return NotificationsPage(items=items, total=total, unread_count=unread, limit=page.limit, offset=page.offset)


@router.post("/{notification_id}/read", status_code=status.HTTP_204_NO_CONTENT)
async def mark_read(notification_id: uuid.UUID, user: CurrentUser, service: Service):
    await service.mark_read(user, notification_id)


@router.post("/read-all")
async def mark_all_read(user: CurrentUser, service: Service):
    return {"marked": await service.mark_all_read(user)}
