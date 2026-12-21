"""Joylashuv ma'lumotnomasi: viloyat → shahar → tuman (TZ 6.4, 8.5, 17).

Bu "ma'lumotnoma" (reference data) jadvallari: foydalanuvchi ularni
o'zgartirmaydi, faqat tanlaydi. E'lon (listing) va manzil keyinroq shu
jadvallarga `city_id` / `district_id` orqali bog'lanadi.

Nima uchun matn emas, alohida jadval?
- "Toshkent", "Tashkent", "toshkent " — matnda bir shahar uch xil yozilardi,
  filtr esa ularni har xil shahar deb o'ylardi. ID bilan bunday xato bo'lmaydi.
- Frontend ro'yxatni tayyor oladi (dropdown), foydalanuvchi qo'lda yozmaydi.
- Nomi o'zgarsa (masalan, shahar qayta nomlansa), bitta qatorni yangilash kifoya.

`slug` — o'zgarmas, inson o'qiy oladigan kalit (masalan, "samarqand").
U seed (boshlang'ich ma'lumot) qayta ishga tushganda qaysi qator qaysiligini
aniqlash va URL'lar uchun (/catalog/samarqand) kerak.

`is_active` — qatorni o'chirmasdan yashirish. O'chirib bo'lmaydi: unga
e'lonlar bog'langan bo'lishi mumkin.
"""

import uuid

from sqlalchemy import Boolean, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin


class LocationMixin:
    """Uch jadvalda ham bir xil ustunlar. TZ: o'zbek tili asosiy, rus tili qo'shimcha."""

    slug: Mapped[str] = mapped_column(String(64))
    name_uz: Mapped[str] = mapped_column(String(100))
    name_ru: Mapped[str] = mapped_column(String(100))
    # Ro'yxatdagi tartib: masalan, Toshkent har doim birinchi bo'lsin.
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class Region(UUIDPrimaryKeyMixin, TimestampMixin, LocationMixin, Base):
    """Viloyat (shuningdek Qoraqalpog'iston Respublikasi va Toshkent shahri)."""

    __tablename__ = "regions"
    __table_args__ = (UniqueConstraint("slug", name="uq_regions_slug"),)


class City(UUIDPrimaryKeyMixin, TimestampMixin, LocationMixin, Base):
    __tablename__ = "cities"
    # Slug faqat viloyat ichida unikal: turli viloyatlarda bir xil nomli
    # shahar bo'lishi mumkin.
    __table_args__ = (UniqueConstraint("region_id", "slug", name="uq_cities_region_id_slug"),)

    # ondelete=RESTRICT: shahri bor viloyatni tasodifan o'chirib bo'lmaydi.
    # Alohida index=True kerak emas: UNIQUE(region_id, slug) indeksi region_id
    # bilan boshlanadi, "shu viloyat shaharlari" so'rovini u tezlashtiradi.
    region_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("regions.id", ondelete="RESTRICT"))


class District(UUIDPrimaryKeyMixin, TimestampMixin, LocationMixin, Base):
    """Shahar ichidagi tuman (masalan, Toshkentdagi Chilonzor tumani)."""

    __tablename__ = "districts"
    __table_args__ = (UniqueConstraint("city_id", "slug", name="uq_districts_city_id_slug"),)

    city_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("cities.id", ondelete="RESTRICT"))
