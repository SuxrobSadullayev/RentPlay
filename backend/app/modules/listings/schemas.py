"""E'lonlarni qabul qilish va qaytarish shakllari.

Uch xil ko'rinish — kim so'rayotganiga qarab:
- ListingPublicOut — hamma (Guest ham): aniq manzil YO'Q, ichki holatlar yo'q.
- ListingOwnerOut  — e'lon egasi: + status, manzil, rad etish sababi.
- ListingAdminOut  — moderator: + egasining ID'si.

Pul maydonlari — tiyinda. 1 so'm = 100 tiyin, shuning uchun `multiple_of=100`:
UZS'da tiyin amalda ishlatilmaydi, "150 000,37 so'm" narx bo'lishi mumkin emas.
"""

import uuid
from datetime import UTC, datetime
from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints, field_validator

from app.core.storage import get_storage
from app.modules.listings.models import ConsoleCondition, ConsoleModel, Listing, ListingImage, ListingStatus
from app.modules.locations.schemas import CityOut, DistrictOut
from app.modules.users.schemas import PublicUserOut

SOM = 100  # tiyin

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=120)]
Description = Annotated[str, StringConstraints(strip_whitespace=True, max_length=5000)]
ItemName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Address = Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=300)]

DailyPrice = Annotated[int, Field(ge=1_000 * SOM, le=5_000_000 * SOM, multiple_of=SOM)]
Deposit = Annotated[int, Field(ge=0, le=50_000_000 * SOM, multiple_of=SOM)]
DeliveryPrice = Annotated[int, Field(ge=0, le=500_000 * SOM, multiple_of=SOM)]
MinDays = Annotated[int, Field(ge=1, le=30)]
MaxDays = Annotated[int, Field(ge=1, le=90)]
Controllers = Annotated[int, Field(ge=0, le=8)]
# PS4 2013-yilda chiqqan: undan oldingi yil — aniq xato.
Year = Annotated[int, Field(ge=2013)]


def _clean_names(names: list[str] | None, limit: int) -> list[str] | None:
    """Bo'sh joylarni olib tashlash va takrorlarni ("FIFA 24", "fifa 24") birlashtirish."""
    if names is None:
        return None
    seen: set[str] = set()
    result = []
    for name in names:
        key = name.casefold()
        if key not in seen:
            seen.add(key)
            result.append(name)
    if len(result) > limit:
        raise ValueError(f"Ko'pi bilan {limit} ta")
    return result


class _ListingFields(BaseModel):
    """Yaratish va tahrirlashda umumiy tekshiruvlar."""

    @field_validator("manufacture_year", check_fields=False)
    @classmethod
    def year_not_in_future(cls, v: int | None) -> int | None:
        if v is not None and v > datetime.now(UTC).year:
            raise ValueError("Ishlab chiqarilgan yil kelajakda bo'lishi mumkin emas")
        return v

    @field_validator("games", check_fields=False)
    @classmethod
    def clean_games(cls, v: list[str] | None) -> list[str] | None:
        return _clean_names(v, limit=50)

    @field_validator("accessories", check_fields=False)
    @classmethod
    def clean_accessories(cls, v: list[str] | None) -> list[str] | None:
        return _clean_names(v, limit=20)


class ListingCreateIn(_ListingFields):
    title: Title
    description: Description = ""
    console_model: ConsoleModel
    condition: ConsoleCondition
    manufacture_year: Year | None = None

    controllers_count: Controllers = 1
    has_hdmi_cable: bool = True
    has_power_cable: bool = True
    has_charging_cable: bool = False
    games: list[ItemName] = []
    accessories: list[ItemName] = []

    daily_price: DailyPrice
    deposit_amount: Deposit = 0
    delivery_price: DeliveryPrice | None = None
    min_rental_days: MinDays = 1
    max_rental_days: MaxDays | None = None

    city_id: uuid.UUID
    district_id: uuid.UUID | None = None
    pickup_available: bool = True
    delivery_available: bool = False
    pickup_address: Address | None = None


class ListingUpdateIn(_ListingFields):
    """PATCH: faqat yuborilgan maydonlar o'zgaradi.

    `= None` default, lekin tip `str` (Optional emas): maydonni yubormaslik
    mumkin, ammo majburiy maydonga `null` yuborsa — 422 xato. Optional
    tiplilarga (district_id, delivery_price, ...) `null` = "tozalash".
    """

    title: Title = None
    description: Description = None
    console_model: ConsoleModel = None
    condition: ConsoleCondition = None
    manufacture_year: Year | None = None

    controllers_count: Controllers = None
    has_hdmi_cable: bool = None
    has_power_cable: bool = None
    has_charging_cable: bool = None
    games: list[ItemName] = None
    accessories: list[ItemName] = None

    daily_price: DailyPrice = None
    deposit_amount: Deposit = None
    delivery_price: DeliveryPrice | None = None
    min_rental_days: MinDays = None
    max_rental_days: MaxDays | None = None

    city_id: uuid.UUID = None
    district_id: uuid.UUID | None = None
    pickup_available: bool = None
    delivery_available: bool = None
    pickup_address: Address | None = None


class ImageOrderIn(BaseModel):
    image_ids: list[uuid.UUID] = Field(min_length=1, max_length=50)


class RejectIn(BaseModel):
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=500)]


# ------------------------------------------------------------------ javoblar

class ImageOut(BaseModel):
    """Bazada faqat kalit saqlanadi; URL har safar storage'dan yasaladi.
    Shunda S3/CDN manzili o'zgarsa, bazadagi minglab qatorni yangilash shart emas."""

    id: uuid.UUID
    url: str
    width: int
    height: int

    @classmethod
    def from_image(cls, image: ListingImage) -> "ImageOut":
        return cls(id=image.id, url=get_storage().url(image.storage_key),
                   width=image.width, height=image.height)


class ListingPublicOut(BaseModel):
    id: uuid.UUID
    slug: str
    title: str
    description: str
    images: list[ImageOut]  # birinchisi — asosiy rasm
    console_model: ConsoleModel
    condition: ConsoleCondition
    manufacture_year: int | None

    controllers_count: int
    has_hdmi_cable: bool
    has_power_cable: bool
    has_charging_cable: bool
    games: list[str]
    accessories: list[str]

    daily_price: int
    deposit_amount: int
    delivery_price: int | None
    min_rental_days: int
    max_rental_days: int | None

    city: CityOut
    district: DistrictOut | None
    pickup_available: bool
    delivery_available: bool

    owner: PublicUserOut
    published_at: datetime | None

    @classmethod
    def _base(cls, listing: Listing) -> dict:
        return {
            **{name: getattr(listing, name) for name in ListingPublicOut.model_fields
               if name not in {"images", "games", "accessories", "city", "district", "owner"}},
            "images": [ImageOut.from_image(i) for i in listing.images],
            "games": [g.name for g in listing.games],
            "accessories": [a.name for a in listing.accessories],
            "city": CityOut.model_validate(listing.city),
            "district": DistrictOut.model_validate(listing.district) if listing.district else None,
            "owner": PublicUserOut.from_user(listing.owner),
        }

    @classmethod
    def from_listing(cls, listing: Listing) -> "ListingPublicOut":
        return cls(**cls._base(listing))


class ListingOwnerOut(ListingPublicOut):
    status: ListingStatus
    pickup_address: str | None
    rejection_reason: str | None
    submitted_at: datetime | None
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_listing(cls, listing: Listing) -> "ListingOwnerOut":
        extra = {name: getattr(listing, name) for name in
                 ("status", "pickup_address", "rejection_reason", "submitted_at", "created_at", "updated_at")}
        return cls(**cls._base(listing), **extra)


class ListingAdminOut(ListingOwnerOut):
    owner_id: uuid.UUID

    @classmethod
    def from_listing(cls, listing: Listing) -> "ListingAdminOut":
        return cls(**ListingOwnerOut.from_listing(listing).model_dump(), owner_id=listing.owner_id)
