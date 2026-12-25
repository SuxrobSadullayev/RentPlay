import enum
import uuid
from datetime import date, datetime
from typing import Annotated

from pydantic import AfterValidator, BaseModel, BeforeValidator, Field, StringConstraints


def _digits(value: object) -> object:
    """Karta raqami odatda "8600 1234 5678 9012" ko'rinishida yoziladi."""
    return value.replace(" ", "").replace("-", "") if isinstance(value, str) else value


CardNumber = Annotated[str, BeforeValidator(_digits), StringConstraints(pattern=r"^[0-9]{16}$")]
Holder = Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=100),
                   AfterValidator(str.upper)]


class PayoutState(enum.StrEnum):
    UPCOMING = "UPCOMING"  # to'langan, ijara hali yakunlanmagan
    WAITING = "WAITING"  # yakunlangan, kutish muddati (payout_hold_days) o'tmagan
    READY = "READY"  # admin o'tkazishi kerak
    PAID = "PAID"


class PayoutCardIn(BaseModel):
    number: CardNumber
    holder: Holder


class PayoutCardOut(BaseModel):
    model_config = {"from_attributes": True}

    last4: str
    holder: str
    updated_at: datetime


class EarningsOut(BaseModel):
    """Host puli, tiyinda (komissiya allaqachon ayirilgan)."""

    upcoming: int
    waiting: int
    ready: int
    paid: int
    hold_days: int
    card: PayoutCardOut | None


class EarningOut(BaseModel):
    booking_id: uuid.UUID
    listing_title: str
    start_date: date
    end_date: date
    amount: int
    state: PayoutState
    available_at: datetime | None  # shu paytdan o'tkazish mumkin (UPCOMING'da hali noma'lum)
    payout_id: uuid.UUID | None


class PayoutOut(BaseModel):
    model_config = {"from_attributes": True}

    id: uuid.UUID
    host_id: uuid.UUID
    amount: int
    card_last4: str
    card_holder: str
    reference: str
    paid_on: date
    created_at: datetime


class AdminPayoutOut(PayoutOut):
    host_name: str


class DueHostOut(BaseModel):
    host_id: uuid.UUID
    host_name: str
    amount: int
    bookings: int
    ready_since: datetime
    has_card: bool


class AdminCardOut(PayoutCardOut):
    number: str  # to'liq raqam: admin shu kartaga o'tkazadi


class DueDetailOut(BaseModel):
    host_id: uuid.UUID
    host_name: str
    host_phone: str
    amount: int
    card: AdminCardOut | None
    items: list[EarningOut]


class PayoutIn(BaseModel):
    host_id: uuid.UUID
    # Admin ko'rgan va o'tkazgan summa va karta. Shu orada o'zgargan bo'lsa — 409, noto'g'ri yozuv qolmaydi.
    expected_amount: Annotated[int, Field(gt=0)]
    expected_card_last4: Annotated[str, StringConstraints(pattern=r"^[0-9]{4}$")]
    reference: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=100)]
    paid_on: date
