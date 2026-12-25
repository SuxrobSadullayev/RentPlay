"""Rate limiting: "shu kalit bo'yicha N soniyada ko'pi bilan M ta urinish".

Algoritm — qat'iy oyna (fixed window): kalit + oyna raqami bo'yicha hisoblagich.
Redis'da: INCR (atomar, parallel so'rovlar ham to'g'ri sanaladi) + EXPIRE (eski oyna o'zi o'chadi).

Qayerda: parol bilan kirish (TZ 7: brute-force himoyasi), OTP so'rovlari IP bo'yicha va kunlik SMS byudjeti.
Bitta raqamga OTP va chat cheklovlari bazada (ular baribir bazaga yoziladigan narsalarni sanaydi).
"""

import time
from ipaddress import IPv6Address, ip_address
from typing import Protocol

from redis.asyncio import Redis

from app.core.redis import get_redis


def client_ip_key(ip: str | None) -> str:
    """IP'ni rate limit kalitiga aylantiradi.

    IPv6'da provayder bitta mijozga butun /64 tarmoqni beradi (2^64 ta manzil). To'liq manzilni sanasak,
    hujumchi har so'rovda yangisini olib, chegarani aylanib o'tadi — shuning uchun /64 bitta mijoz hisoblanadi.
    """
    try:
        address = ip_address(ip or "")
    except ValueError:  # IP yo'q yoki IP emas (testlarda "testclient")
        return ip or "unknown"
    if isinstance(address, IPv6Address):
        if address.ipv4_mapped:  # ::ffff:1.2.3.4 — aslida IPv4
            return str(address.ipv4_mapped)
        return f"{IPv6Address(int(address) >> 64 << 64)}/64"
    return str(address)


class RateLimiter(Protocol):
    async def count(self, key: str, window_seconds: int) -> int:
        """Urinishni sanaydi va shu oynadagi tartib raqamini qaytaradi (1, 2, 3, ...)."""

    async def hit(self, key: str, limit: int, window_seconds: int) -> bool:
        """Urinishni sanaydi. Chegaradan oshgan bo'lsa — False."""


class MemoryRateLimiter:
    """Bitta jarayon uchun. Development va testlar."""

    def __init__(self) -> None:
        self._counts: dict[str, int] = {}

    async def count(self, key: str, window_seconds: int) -> int:
        if len(self._counts) > 100_000:  # xotira cheksiz o'smasin
            self._counts.clear()
        bucket = f"{key}:{int(time.time() // window_seconds)}"
        self._counts[bucket] = self._counts.get(bucket, 0) + 1
        return self._counts[bucket]

    async def hit(self, key: str, limit: int, window_seconds: int) -> bool:
        return await self.count(key, window_seconds) <= limit

    def reset(self) -> None:
        self._counts.clear()


class RedisRateLimiter:
    def __init__(self, redis: Redis) -> None:
        self.redis = redis

    async def count(self, key: str, window_seconds: int) -> int:
        bucket = f"ratelimit:{key}:{int(time.time() // window_seconds)}"
        async with self.redis.pipeline(transaction=True) as pipe:
            pipe.incr(bucket)
            pipe.expire(bucket, window_seconds)
            count, _ = await pipe.execute()
        return count

    async def hit(self, key: str, limit: int, window_seconds: int) -> bool:
        return await self.count(key, window_seconds) <= limit


_memory = MemoryRateLimiter()


def get_rate_limiter() -> RateLimiter:
    redis = get_redis()
    return RedisRateLimiter(redis) if redis is not None else _memory
