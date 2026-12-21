"""Chat shakllari."""

import uuid
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, StringConstraints

from app.core.storage import get_storage
from app.modules.bookings.models import BookingStatus
from app.modules.messaging.models import Message

Body = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class OpenConversationIn(BaseModel):
    booking_id: uuid.UUID


class MessageIn(BaseModel):
    body: Body


class ReadIn(BaseModel):
    # Qaysi xabargacha o'qildi. Berilmasa — hammasi.
    up_to_seq: int | None = None


class ReportIn(BaseModel):
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=500)]


class ImageOut(BaseModel):
    url: str
    width: int
    height: int


class MessageOut(BaseModel):
    id: uuid.UUID
    seq: int
    conversation_id: uuid.UUID
    sender_id: uuid.UUID | None
    body: str | None
    was_masked: bool
    image: ImageOut | None
    created_at: datetime

    @classmethod
    def from_message(cls, m: Message) -> "MessageOut":
        image = None
        if m.image_key:
            image = ImageOut(url=get_storage().url(m.image_key), width=m.image_width, height=m.image_height)
        return cls(id=m.id, seq=m.seq, conversation_id=m.conversation_id, sender_id=m.sender_id, body=m.body,
                   was_masked=m.was_masked, image=image, created_at=m.created_at)


class OtherPartyOut(BaseModel):
    id: uuid.UUID
    first_name: str


class ConversationOut(BaseModel):
    id: uuid.UUID
    booking_id: uuid.UUID
    booking_status: BookingStatus
    listing_title: str
    other_party: OtherPartyOut
    last_message: MessageOut | None
    unread_count: int
    # "O'qildi" belgilari: seq ≤ other_last_read_seq bo'lgan mening xabarlarim — o'qilgan (✓✓).
    my_last_read_seq: int
    other_last_read_seq: int
    can_write: bool


class MessagesPage(BaseModel):
    conversation: ConversationOut
    items: list[MessageOut]  # seq bo'yicha o'sish tartibida (eskisi tepada)
    has_more: bool
