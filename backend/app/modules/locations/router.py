"""Joylashuv endpoint'lari (TZ 19.4). Token shart emas: Guest ham shahar tanlaydi.

Pagination yo'q — ataylab: bu kichik ma'lumotnoma (o'nlab qator), frontend
dropdown uchun butun ro'yxatni bir martada oladi.

`Cache-Control`: ro'yxat deyarli o'zgarmaydi, shuning uchun brauzer va CDN
javobni 1 soat saqlab, serverga qayta-qayta murojaat qilmasligi mumkin.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Response

from app.modules.auth.dependencies import DbSession
from app.modules.locations.schemas import CityOut, DistrictOut, RegionOut
from app.modules.locations.service import LocationService

router = APIRouter(prefix="/locations", tags=["locations"])

CACHE_HEADER = "public, max-age=3600"


def get_location_service(db: DbSession) -> LocationService:
    return LocationService(db)


Service = Annotated[LocationService, Depends(get_location_service)]


@router.get("/regions", response_model=list[RegionOut])
async def list_regions(service: Service, response: Response) -> list[RegionOut]:
    response.headers["Cache-Control"] = CACHE_HEADER
    return await service.list_regions()


@router.get("/cities", response_model=list[CityOut])
async def list_cities(
    service: Service, response: Response, region_id: uuid.UUID | None = None
) -> list[CityOut]:
    """Barcha shaharlar yoki `region_id` berilsa — faqat o'sha viloyatniki."""
    response.headers["Cache-Control"] = CACHE_HEADER
    return await service.list_cities(region_id)


@router.get("/districts", response_model=list[DistrictOut])
async def list_districts(service: Service, response: Response, city_id: uuid.UUID) -> list[DistrictOut]:
    """Shahar tumanlari. `city_id` majburiy: barcha tumanlar ro'yxati hech kimga kerak emas."""
    response.headers["Cache-Control"] = CACHE_HEADER
    return await service.list_districts(city_id)
