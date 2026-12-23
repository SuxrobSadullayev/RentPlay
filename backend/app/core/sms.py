"""SMS yuborish.

Service "SMS yubor" deydi, lekin qaysi provayder orqali yuborilishini bilmaydi:
    SMS_PROVIDER=console — terminalga chiqaradi (development)
    SMS_PROVIDER=eskiz   — Eskiz.uz (production)
Testlarda soxta sender qo'yiladi va yuborilgan kodni test o'zi o'qiydi.

Eskiz bo'yicha muhim (TZ 7.4):
- Matn Eskiz kabinetida TASDIQLANGAN shablonga mos bo'lishi kerak, aks holda SMS ketmaydi.
  OTP matni shu faylda emas, auth/otp.py'da (SMS_TEXT) — shablonni o'zgartirsangiz, ikkalasini birga.
- API'ning aniq yo'llari va maydonlari Eskiz hujjatiga qarab tekshirilsin (https://documenter.getpostman.com/view/663428/RzfmES4z).
"""

import logging
from functools import lru_cache
from typing import Protocol

import httpx

from app.core.config import get_settings
from app.core.exceptions import AppError

logger = logging.getLogger("rentplay.sms")


class SmsUnavailable(AppError):
    status_code = 503
    code = "SMS_UNAVAILABLE"


class SmsSender(Protocol):
    async def send(self, phone: str, text: str) -> None: ...


class ConsoleSmsSender:
    async def send(self, phone: str, text: str) -> None:
        logger.warning("[DEV SMS] %s: %s", phone, text)


class EskizSmsSender:
    """Eskiz.uz: email+parol bilan token olinadi (≈30 kun amal qiladi), keyin har SMS shu token bilan.

    Token xotirada saqlanadi; Eskiz 401 qaytarsa (muddati o'tgan) — bir marta qayta kiriladi.
    """

    def __init__(self, base_url: str, email: str, password: str, sender: str,
                 transport: httpx.AsyncBaseTransport | None = None):
        self.email, self.password, self.sender = email, password, sender
        self._client = httpx.AsyncClient(base_url=base_url.rstrip("/") + "/", timeout=10, transport=transport)
        self._token: str | None = None

    async def send(self, phone: str, text: str) -> None:
        data = {"mobile_phone": phone.removeprefix("+"), "message": text, "from": self.sender}
        try:
            response = await self._post_sms(data)
            if response.status_code == 401:  # token eskirgan
                self._token = None
                response = await self._post_sms(data)
            response.raise_for_status()
        except httpx.HTTPError as e:
            # Telefon raqami va matn (unda OTP kod bor!) log'ga yozilmaydi.
            logger.error("Eskiz SMS yuborilmadi: %s", type(e).__name__)
            raise SmsUnavailable("SMS yuborib bo'lmadi. Birozdan keyin qayta urinib ko'ring") from None

    async def _post_sms(self, data: dict) -> httpx.Response:
        token = await self._get_token()
        return await self._client.post("message/sms/send", data=data, headers={"Authorization": f"Bearer {token}"})

    async def _get_token(self) -> str:
        if self._token is None:
            response = await self._client.post("auth/login", data={"email": self.email, "password": self.password})
            response.raise_for_status()
            self._token = response.json()["data"]["token"]
        return self._token


@lru_cache
def get_sms_sender() -> SmsSender:
    settings = get_settings()
    if settings.sms_provider == "eskiz":
        return EskizSmsSender(settings.eskiz_base_url, settings.eskiz_email, settings.eskiz_password,
                              settings.eskiz_sender)
    return ConsoleSmsSender()
