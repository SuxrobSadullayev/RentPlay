"""Nizo shakllari."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from app.core.storage import get_storage
from app.modules.bookings.models import Party
from app.modules.bookings.schemas import BookingOut
from app.modules.disputes.models import (
    DepositDecision,
    Dispute,
    DisputeCategory,
    DisputeEvidence,
    DisputeStatus,
    Resolution,
)
from app.modules.handovers.schemas import HandoverRecordOut

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=2000)]


class DisputeOpenIn(BaseModel):
    category: DisputeCategory
    description: Text
    claimed_amount: Annotated[int, Field(ge=0)] | None = None  # faqat host, tiyinda


class ResolveIn(BaseModel):
    resolution: Resolution
    decision: Text
    # COMPLETED — ijara yakunlangan deb hisoblanadi; REFUND_PENDING — renter'ga pul qaytarilishi kerak;
    # CANCELLED — faqat RENTER_NO_SHOW: ijara bo'lmagan, pul qaytarilmaydi (host'ga o'tadi).
    booking_outcome: Literal["COMPLETED", "REFUND_PENDING", "CANCELLED"]
    # Faqat REFUND_PENDING bilan, tiyinda. Bo'sh — to'liq summa; kamroq — qisman qaytarish (qolgani host'ga).
    # Butun so'm (100 tiyin): tiyinlar bilan qaytarib bo'lmaydi va host'ga qolgan qism ham butun chiqsin.
    refund_amount: Annotated[int, Field(gt=0, multiple_of=100)] | None = None
    deposit_decision: DepositDecision | None = None
    awarded_amount: Annotated[int, Field(gt=0)] | None = None


class ImageOut(BaseModel):
    url: str
    width: int
    height: int


class EvidenceOut(BaseModel):
    id: uuid.UUID
    party: Party
    note: str | None
    image: ImageOut | None
    created_at: datetime

    @classmethod
    def from_evidence(cls, e: DisputeEvidence) -> "EvidenceOut":
        image = (ImageOut(url=get_storage().url(e.image_key), width=e.image_width, height=e.image_height)
                 if e.image_key else None)
        return cls(id=e.id, party=e.party, note=e.note, image=image, created_at=e.created_at)


class EventOut(BaseModel):
    action: str
    note: str | None
    created_at: datetime


class DisputeOut(BaseModel):
    id: uuid.UUID
    booking_id: uuid.UUID
    opened_by: Party
    category: DisputeCategory
    description: str
    claimed_amount: int | None
    status: DisputeStatus
    resolution: Resolution | None
    decision: str | None
    deposit_decision: DepositDecision | None
    awarded_amount: int | None
    resolved_at: datetime | None
    created_at: datetime
    evidence: list[EvidenceOut]
    events: list[EventOut]

    @classmethod
    def from_dispute(cls, d: Dispute) -> "DisputeOut":
        return cls(
            id=d.id, booking_id=d.booking_id, opened_by=d.opened_by, category=d.category, description=d.description,
            claimed_amount=d.claimed_amount, status=d.status, resolution=d.resolution, decision=d.decision,
            deposit_decision=d.deposit_decision, awarded_amount=d.awarded_amount, resolved_at=d.resolved_at,
            created_at=d.created_at, evidence=[EvidenceOut.from_evidence(e) for e in d.evidence],
            events=[EventOut(action=e.action, note=e.note, created_at=e.created_at) for e in d.events],
        )


class DisputeAdminOut(DisputeOut):
    assigned_admin_id: uuid.UUID | None


class DisputeCaseOut(BaseModel):
    """Admin uchun to'liq ish: nizo, bron va ikki dalolatnoma (TZ 16.5 "rasmlar va dalillar")."""

    dispute: DisputeAdminOut
    booking: BookingOut
    handovers: list[HandoverRecordOut]
