"""WebSocket ulanishlari markazi: "kimga yangi xabar haqida darhol aytish kerak?".

Xabar REST orqali yuboriladi va bazaga yoziladi (yagona haqiqat manbai). WebSocket faqat
"yangi xabar keldi" degan BILDIRISH uchun. Ulanish uzilib qolsa hech narsa yo'qolmaydi:
ilova qayta ulanganda `GET /conversations/{id}/messages?after=<oxirgi seq>` bilan
o'tkazib yuborilganlarini oladi.

CHEKLOV: ulanishlar shu jarayon (process) xotirasida saqlanadi. Bitta uvicorn worker'da
ishlaydi. Bir nechta worker yoki server bo'lganda Redis Pub/Sub kerak bo'ladi (15-bosqich):
`publish()` Redis'ga yozadi, har bir worker o'z ulanishlariga tarqatadi. Interfeys o'zgarmaydi.
"""

import logging
import uuid
from collections import defaultdict

from fastapi import WebSocket

log = logging.getLogger(__name__)


class ChatHub:
    def __init__(self) -> None:
        # Bitta foydalanuvchi bir nechta qurilmadan (telefon + kompyuter) ulangan bo'lishi mumkin.
        self._connections: dict[uuid.UUID, set[WebSocket]] = defaultdict(set)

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
        for user_id in user_ids:
            for ws in list(self._connections.get(user_id, ())):
                try:
                    await ws.send_json(payload)
                except Exception:  # uzilgan ulanish — bitta yomon ulanish boshqalarga xalal bermasin
                    log.info("WebSocket'ga yuborib bo'lmadi, ulanish olib tashlandi")
                    self.disconnect(user_id, ws)


hub = ChatHub()
