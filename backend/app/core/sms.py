"""SMS yuborish.

Service "SMS yubor" deydi, lekin qaysi provayder orqali yuborilishini
bilmaydi. Hozircha kod faqat terminalga chiqadi (development). Keyin
Eskiz.uz yoki Play Mobile ulanganda faqat shu faylga yangi klass
qo'shiladi; auth kodi o'zgarmaydi. Testlarda esa soxta sender
qo'yiladi va yuborilgan kodni test o'zi o'qiydi.
"""

import logging
from typing import Protocol

logger = logging.getLogger("rentplay.sms")


class SmsSender(Protocol):
    async def send(self, phone: str, text: str) -> None: ...


class ConsoleSmsSender:
    async def send(self, phone: str, text: str) -> None:
        logger.warning("[DEV SMS] %s: %s", phone, text)


_sender = ConsoleSmsSender()


def get_sms_sender() -> SmsSender:
    return _sender
