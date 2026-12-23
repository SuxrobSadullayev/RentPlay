"""Telegram Bot API klienti (httpx).

Token so'rov URL'ining ichida bo'ladi (`/bot<TOKEN>/sendMessage`). Shuning uchun:
- httpx'ning INFO log'i (har so'rovni URL bilan yozadi) o'chiriladi;
- xatolardan faqat turi va Telegram'ning izohi olinadi, URL hech qachon log'ga yoki javobga tushmaydi.
"""

import logging
from functools import lru_cache
from typing import Any, Protocol

import httpx

from app.core.config import get_settings

logging.getLogger("httpx").setLevel(logging.WARNING)


class TelegramError(Exception):
    """Bot API xatosi. `status` None — tarmoq xatosi (Telegram'gacha yetib bormadi)."""

    def __init__(self, status: int | None, description: str = "", retry_after: int | None = None):
        super().__init__(f"Telegram {status}: {description}")
        self.status = status
        self.description = description
        self.retry_after = retry_after

    @property
    def blocked(self) -> bool:
        """Foydalanuvchi botni bloklagan yoki o'chirgan — qayta urinishdan foyda yo'q."""
        return self.status == 403


class TelegramClient(Protocol):
    username: str

    async def send_message(self, chat_id: int, text: str, reply_markup: dict | None = None) -> None: ...

    async def get_updates(self, offset: int | None, timeout: int) -> list[dict]: ...

    async def delete_webhook(self) -> None: ...


class BotApiClient:
    def __init__(self, token: str, username: str, api_url: str, transport: httpx.AsyncBaseTransport | None = None):
        self.username = username
        # read: long polling 25 s + zaxira.
        self._client = httpx.AsyncClient(
            base_url=f"{api_url.rstrip('/')}/bot{token}/", timeout=httpx.Timeout(10, read=40), transport=transport
        )

    async def _call(self, method: str, payload: dict) -> Any:
        try:
            response = await self._client.post(method, json=payload)
        except httpx.HTTPError as e:
            raise TelegramError(None, type(e).__name__) from None
        try:
            data = response.json()
        except ValueError:
            raise TelegramError(response.status_code, "javob JSON emas") from None
        if not data.get("ok"):
            params = data.get("parameters") or {}
            raise TelegramError(response.status_code, str(data.get("description", ""))[:200], params.get("retry_after"))
        return data.get("result")

    async def send_message(self, chat_id: int, text: str, reply_markup: dict | None = None) -> None:
        payload: dict = {"chat_id": chat_id, "text": text, "parse_mode": "HTML", "link_preview_options": {"is_disabled": True}}
        if reply_markup is not None:
            payload["reply_markup"] = reply_markup
        await self._call("sendMessage", payload)

    async def get_updates(self, offset: int | None, timeout: int) -> list[dict]:
        payload: dict = {"timeout": timeout, "allowed_updates": ["message"]}
        if offset is not None:
            payload["offset"] = offset
        return await self._call("getUpdates", payload)

    async def delete_webhook(self) -> None:
        # getUpdates webhook o'rnatilgan bo'lsa ishlamaydi (409). Kutib turgan xabarlar o'chirilmaydi.
        await self._call("deleteWebhook", {"drop_pending_updates": False})


@lru_cache
def get_telegram() -> TelegramClient | None:
    """Token va bot nomi berilmagan bo'lsa — None: bot o'chiq, kodlar SMS/konsolga ketadi."""
    settings = get_settings()
    if not (settings.telegram_bot_token and settings.telegram_bot_username):
        return None
    return BotApiClient(settings.telegram_bot_token, settings.telegram_bot_username, settings.telegram_api_url)
