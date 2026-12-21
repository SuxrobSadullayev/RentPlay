"""Joylashuvlarni API orqali qaytarish shakllari.

Ikkala til ham qaytariladi: qaysi birini ko'rsatishni frontend
foydalanuvchi tanlagan tilga qarab o'zi hal qiladi (TZ: til tanlash).
`is_active`, `sort_order`, vaqt maydonlari — ichki narsalar, javobga kirmaydi.
"""

import uuid

from pydantic import BaseModel, ConfigDict


class _LocationOut(BaseModel):
    # from_attributes: Pydantic SQLAlchemy obyektidan maydonlarni to'g'ridan-to'g'ri o'qiydi.
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    slug: str
    name_uz: str
    name_ru: str


class RegionOut(_LocationOut):
    pass


class CityOut(_LocationOut):
    region_id: uuid.UUID


class DistrictOut(_LocationOut):
    city_id: uuid.UUID
