"""Admin panel uchun sxemalar."""

import uuid
from datetime import UTC, datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator

from app.modules.users.models import Role, User, UserStatus
from app.modules.users.schemas import UserOut


class AdminUserOut(UserOut):
    """Admin foydalanuvchi haqida ko'proq narsani ko'radi: blok sababi, muddati."""

    status_reason: str | None
    blocked_until: datetime | None
    is_active: bool  # vaqtincha blok muddati o'tganini ham hisobga oladi
    updated_at: datetime

    @classmethod
    def from_user(cls, user: User) -> "AdminUserOut":
        return cls(
            **UserOut.from_user(user).model_dump(),
            status_reason=user.status_reason,
            blocked_until=user.blocked_until,
            is_active=user.is_active,
            updated_at=user.updated_at,
        )


class ChangeStatusIn(BaseModel):
    # DELETED bu yerda yo'q: akkauntni o'chirish alohida, ehtiyotkor jarayon.
    status: Literal[UserStatus.ACTIVE, UserStatus.BLOCKED]
    reason: str | None = Field(default=None, max_length=500)
    blocked_until: datetime | None = None  # bo'sh = muddatsiz

    @model_validator(mode="after")
    def check(self) -> "ChangeStatusIn":
        if self.status == UserStatus.BLOCKED:
            if not self.reason or not self.reason.strip():
                raise ValueError("Bloklash sababi majburiy")
            if self.blocked_until is not None:
                if self.blocked_until.tzinfo is None:
                    raise ValueError("blocked_until vaqt zonasi bilan bo'lishi kerak")
                if self.blocked_until <= datetime.now(UTC):
                    raise ValueError("blocked_until kelajakda bo'lishi kerak")
        elif self.blocked_until is not None:
            raise ValueError("blocked_until faqat BLOCKED uchun")
        return self


class GrantRoleIn(BaseModel):
    # SUPER_ADMIN API orqali berilmaydi — faqat serverda CLI bilan (app/cli.py).
    role: Literal[Role.ADMIN]


class AuditLogOut(BaseModel):
    id: uuid.UUID
    actor_id: uuid.UUID | None
    action: str
    entity_type: str
    entity_id: uuid.UUID | None
    data: dict[str, Any]
    ip_address: str | None
    created_at: datetime

    model_config = {"from_attributes": True}


# ================================================================ operatsiyalar (14-bosqich)

class DashboardOut(BaseModel):
    """Pul — tiyinda. Davr (`date_from`/`date_to`) pul va bronlarga tegishli; qolganlari — hozirgi holat."""

    users_total: int
    active_hosts: int
    active_listings: int
    listings_pending_moderation: int
    bookings_total: int
    bookings_completed: int
    bookings_refund_pending: int
    gmv: int
    commission: int
    refunds: int
    payouts_due: int  # hozir host'larga o'tkazilishi kerak bo'lgan pul
    open_disputes: int
    open_message_reports: int


class PaymentAdminOut(BaseModel):
    model_config = {"from_attributes": True}

    id: uuid.UUID
    booking_id: uuid.UUID
    provider: str
    provider_transaction_id: str
    amount: int
    status: str
    provider_state: int
    cancel_reason: int | None
    created_at: datetime


class PaymentEventOut(BaseModel):
    model_config = {"from_attributes": True}

    method: str
    request: dict
    response: dict
    ip_address: str | None
    created_at: datetime


class PaymentDetailOut(BaseModel):
    payment: PaymentAdminOut
    events: list[PaymentEventOut]


class RefundIn(BaseModel):
    reference: str = Field(min_length=3, max_length=100, description="Bank o'tkazmasi raqami yoki izoh")


class ResolveReportIn(BaseModel):
    note: str = Field(min_length=3, max_length=500)


class MessageReportOut(BaseModel):
    id: uuid.UUID
    reason: str
    reporter_id: uuid.UUID
    message_id: uuid.UUID
    conversation_id: uuid.UUID
    sender_id: uuid.UUID | None
    message_body: str | None  # aynan shikoyat qilingan xabar — butun chat emas
    resolved_at: datetime | None
    resolution_note: str | None
    created_at: datetime
