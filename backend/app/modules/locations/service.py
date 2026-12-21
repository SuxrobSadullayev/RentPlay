"""Joylashuvlar bilan ishlash: o'qish va seed.

Asosiy qoida: foydalanuvchiga faqat FAOL joylashuvlar ko'rinadi, va
faol bo'lmagan ota-element (viloyat/shahar) ichidagilar ham ko'rinmaydi.
Aks holda admin viloyatni yashirsa ham, uning shaharlari ro'yxatda
qolib ketardi.
"""

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import NotFound
from app.modules.locations.data import REGIONS
from app.modules.locations.models import City, District, Region


class LocationNotFound(NotFound):
    code = "LOCATION_NOT_FOUND"


class LocationService:
    def __init__(self, session: AsyncSession):
        self.db = session

    async def list_regions(self) -> list[Region]:
        rows = await self.db.scalars(
            select(Region).where(Region.is_active).order_by(Region.sort_order, Region.name_uz)
        )
        return list(rows)

    async def list_cities(self, region_id: uuid.UUID | None = None) -> list[City]:
        # JOIN: shahar faqat viloyati ham faol bo'lsa ko'rinadi.
        query = (
            select(City)
            .join(Region, City.region_id == Region.id)
            .where(City.is_active, Region.is_active)
        )
        if region_id is not None:
            await self._active_region(region_id)
            query = query.where(City.region_id == region_id)
        return list(await self.db.scalars(query.order_by(City.sort_order, City.name_uz)))

    async def list_districts(self, city_id: uuid.UUID) -> list[District]:
        await self._active_city(city_id)
        rows = await self.db.scalars(
            select(District)
            .where(District.city_id == city_id, District.is_active)
            .order_by(District.sort_order, District.name_uz)
        )
        return list(rows)

    async def ensure_city_district(self, city_id: uuid.UUID, district_id: uuid.UUID | None) -> None:
        """Boshqa modullar uchun (masalan, e'lon): shahar faolmi, tuman shu shaharnikimi?

        Tekshirilmasa, host Toshkent shahrini va Samarqanddagi tumanni tanlab,
        katalog filtrlarini chalkashtirib yuborishi mumkin edi.
        """
        await self._active_city(city_id)
        if district_id is not None:
            district = await self.db.get(District, district_id)
            if district is None or not district.is_active or district.city_id != city_id:
                raise LocationNotFound("Tuman topilmadi yoki tanlangan shaharga tegishli emas",
                                       code="DISTRICT_NOT_IN_CITY")

    async def _active_region(self, region_id: uuid.UUID) -> Region:
        region = await self.db.get(Region, region_id)
        if region is None or not region.is_active:
            # Noto'g'ri ID uchun bo'sh ro'yxat emas, aniq xato: frontend
            # "hech narsa yo'q" va "noto'g'ri so'rov"ni farqlay olsin.
            raise LocationNotFound("Viloyat topilmadi")
        return region

    async def _active_city(self, city_id: uuid.UUID) -> City:
        city = await self.db.get(City, city_id)
        if city is None or not city.is_active:
            raise LocationNotFound("Shahar topilmadi")
        await self._active_region(city.region_id)
        return city


async def seed_locations(db: AsyncSession) -> dict[str, int]:
    """`data.py` dagi ro'yxatni bazaga yozadi. Necha marta ishga tushirsa ham xavfsiz.

    Qator slug bo'yicha topiladi: bor bo'lsa — nomi va tartibi yangilanadi,
    yo'q bo'lsa — qo'shiladi. Hech narsa o'chirilmaydi (unga e'lonlar
    bog'langan bo'lishi mumkin). `is_active` ga tegmaydi: admin yashirgan
    qator seed'dan keyin ham yashirin qoladi.
    """
    created = {"regions": 0, "cities": 0, "districts": 0}

    async def upsert(model, key: dict, slug: str, name_uz: str, name_ru: str, order: int):
        obj = await db.scalar(select(model).filter_by(slug=slug, **key))
        if obj is None:
            obj = model(slug=slug, **key)
            db.add(obj)
            created[model.__tablename__] += 1
        obj.name_uz, obj.name_ru, obj.sort_order = name_uz, name_ru, order
        await db.flush()  # ID kerak: bolalar unga bog'lanadi
        return obj

    for r_order, (r_slug, r_uz, r_ru, cities) in enumerate(REGIONS):
        region = await upsert(Region, {}, r_slug, r_uz, r_ru, r_order)
        for c_order, (c_slug, c_uz, c_ru, districts) in enumerate(cities):
            city = await upsert(City, {"region_id": region.id}, c_slug, c_uz, c_ru, c_order)
            for d_order, (d_slug, d_uz, d_ru) in enumerate(districts):
                await upsert(District, {"city_id": city.id}, d_slug, d_uz, d_ru, d_order)

    await db.commit()
    return created
