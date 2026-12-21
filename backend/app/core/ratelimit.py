"""Rate limiting: "shu kalit bo'yicha N soniyada ko'pi bilan M ta urinish".

Algoritm — qat'iy oyna (fixed window): kalit + oyna raqami bo'yicha hisoblagich.
Redis'da: INCR (atomar, parallel so'rovlar ham to'g'ri sanaladi) + EXPIRE (eski oyna o'zi o'chadi).

Qayerda: parol bilan kirish (TZ 7: brute-force himoyasi). OTP va chat cheklovlari bazada
allaqachon bor (ular baribir bazaga yoziladigan narsalarni sanaydi).
"""

import time
from typing import Protocol

from redis.asyncio import Redis

from app.core.redis import get_redis


class RateLimiter(Protocol):
    async def hit(self, key: str, limit: int, window_seconds: int) -> bool:
        """Urinishni sanaydi. Chegaradan oshgan bo'lsa — False."""


class MemoryRateLimiter:
    """Bitta jarayon uchun. Development va testlar."""

    def __init__(self) -> None:
        self._counts: dict[str, int] = {}

    async def hit(self, key: str, limit: int, window_seconds: int) -> bool:
        bucket = f"{key}:{int(time.time() // window_seconds)}"
        self._counts[bucket] = self._counts.get(bucket, 0) + 1
        if len(self._counts) > 100_000:  # xotira cheksiz o'smasin
            self._counts.clear()
        return self._counts[bucket] <= limit

    def reset(self) -> None:
        self._counts.clear()


class RedisRateLimiter:
    def __init__(self, redis: Redis) -> None:
        self.redis = redis

    async def hit(self, key: str, limit: int, window_seconds: int) -> bool:
        bucket = f"ratelimit:{key}:{int(time.time() // window_seconds)}"
        async with self.redis.pipeline(transaction=True) as pipe:
            pipe.incr(bucket)
            pipe.expire(bucket, window_seconds)
            count, _ = await pipe.execute()
        return count <= limit


_memory = MemoryRateLimiter()


def get_rate_limiter() -> RateLimiter:
    redis = get_redis()
    return RedisRateLimiter(redis) if redis is not None else _memory
