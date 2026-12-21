"""WebSocket ulanishlari markazi: "kimga yangi xabar haqida darhol aytish kerak?".

Xabar REST orqali yuboriladi va bazaga yoziladi (yagona haqiqat manbai). WebSocket faqat
"yangi xabar keldi" degan BILDIRISH uchun. Ulanish uzilib qolsa hech narsa yo'qolmaydi:
ilova qayta ulanganda `GET /conversations/{id}/messages?after=<oxirgi seq>` bilan
o'tkazib yuborilganlarini oladi.

Bir nechta worker / server: ulanishlar har worker'ning o'z xotirasida. Renter 1-worker'ga,
host 2-worker'ga ulangan bo'lsa, 1-worker host'ga to'g'ridan-to'g'ri yubora olmaydi.
Shuning uchun Redis ulangan bo'lsa (`attach_redis`), `publish()` xabarni Redis kanaliga
yozadi, HAR BIR worker kanalni tinglaydi (`listen`) va o'zidagi ulanishlarga tarqatadi.
Redis yo'q bo'lsa — to'g'ridan-to'g'ri (bitta worker). Chaqiruvchi kod farqni bilmaydi.
"""

import asyncio
import json

import logging
import uuid
from collections import defaultdict

from fastapi import WebSocket
from redis.asyncio import Redis

log = logging.getLogger(__name__)


class ChatHub:
    def __init__(self) -> None:
        # Bitta foydalanuvchi bir nechta qurilmadan (telefon + kompyuter) ulangan bo'lishi mumkin.
        self._connections: dict[uuid.UUID, set[WebSocket]] = defaultdict(set)
        self._redis: Redis | None = None

    CHANNEL = "rentplay:hub"

    def attach_redis(self, redis: Redis | None) -> None:
        self._redis = redis

    def connect(self, user_id: uuid.UUID, ws: WebSocket) -> None:
        self._connections[user_id].add(ws)

    def disconnect(self, user_id: uuid.UUID, ws: WebSocket) -> None:
        sockets = self._connections.get(user_id)
        if sockets is not None:
            sockets.discard(ws)
            if not sockets:
                del self._connections[user_id]

    def online(self, user_id: uuid.UUID) -> bool:
        return user_id in self._connections

    async def publish(self, user_ids: list[uuid.UUID], payload: dict) -> None:
        if self._redis is not None:
            message = {"user_ids": [str(u) for u in user_ids], "payload": payload}
            await self._redis.publish(self.CHANNEL, json.dumps(message))
        else:
            await self.deliver(user_ids, payload)

    async def listen(self, ready: asyncio.Event | None = None) -> None:
        """Har bir worker'da fon vazifasi (main.py lifespan): kanaldan o'qib, o'z ulanishlariga tarqatadi."""
        pubsub = self._redis.pubsub()
        await pubsub.subscribe(self.CHANNEL)
        if ready is not None:
            ready.set()
        try:
            async for message in pubsub.listen():
                if message.get("type") != "message":
                    continue
                try:
                    data = json.loads(message["data"])
                    await self.deliver([uuid.UUID(u) for u in data["user_ids"]], data["payload"])
                except Exception:  # bitta buzuq xabar tinglovchini o'ldirmasin
                    log.exception("Hub xabarini tarqatib bo'lmadi")
        finally:
            await pubsub.aclose()

    async def deliver(self, user_ids: list[uuid.UUID], payload: dict) -> None:
        """Faqat SHU worker'dagi ulanishlarga."""
        for user_id in user_ids:
            for ws in list(self._connections.get(user_id, ())):
                try:
                    await ws.send_json(payload)
                except Exception:  # uzilgan ulanish — bitta yomon ulanish boshqalarga xalal bermasin
                    log.info("WebSocket'ga yuborib bo'lmadi, ulanish olib tashlandi")
                    self.disconnect(user_id, ws)


hub = ChatHub()
