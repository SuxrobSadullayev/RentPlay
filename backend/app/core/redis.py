"""Redis ulanishi (ixtiyoriy).

`REDIS_URL` berilmasa — None: rate limiter va chat hub jarayon xotirasida ishlaydi.
Bu development va bitta worker uchun yetarli. Production'da (bir nechta uvicorn worker yoki
server) Redis majburiy: aks holda har worker o'z hisoblagichi va o'z ulanishlarini biladi xolos.
"""

from functools import lru_cache

from redis.asyncio import Redis

from app.core.config import get_settings


@lru_cache
def get_redis() -> Redis | None:
    url = get_settings().redis_url
    return Redis.from_url(url, decode_responses=True) if url else None
