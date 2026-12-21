"""Fayl saqlash joyi (storage) — almashtiriladigan qilib.

Qolgan kod "fayl qayerda turadi?" deb bilmaydi. U faqat uchta amalni chaqiradi:
    save(key, data, content_type)   — saqlash
    delete(key)                     — o'chirish
    url(key)                        — brauzer uchun manzil

`key` — fayl nomi emas, ichki kalit, masalan `listings/<listing_id>/<uuid>.webp`.
U hech qachon foydalanuvchi yuborgan fayl nomidan yasalmaydi: "../../etc/passwd"
kabi nomlar bilan serverdagi boshqa fayllarni ezib yuborish (path traversal) imkonsiz.

OCHIQ va YOPIQ fayllar:
- `listings/...` — e'lon rasmlari, hamma ko'radi → oddiy doimiy manzil (/media/listings/...).
- qolganlari (`handovers/`, `disputes/`, `chat/`) — shaxsiy: konsol egasining uyi, chatdagi
  rasmlar, nizo dalillari. Ular uchun `url()` IMZOLANGAN vaqtinchalik havola qaytaradi:
  /api/v1/files/<key>?exp=<muddat>&sig=<HMAC>. Imzosiz yoki muddati o'tgan havola ishlamaydi,
  havolani "taxmin qilib" topib bo'lmaydi, tarqalib ketgan havola ham bir soatda o'ladi.
  Javob faqat ruxsati bor odamga (chat/bron ishtirokchisi, admin) qaytgani uchun havolani
  faqat ular oladi. S3'da xuddi shu narsa — "presigned URL".

Hozir: LocalStorage (development uchun kompyuter diski).
Keyin: S3Storage — xuddi shu uchta metod bilan. Service kodi o'zgarmaydi,
faqat `get_storage()` boshqa klass qaytaradi.
"""

import asyncio
import base64
import hashlib
import hmac
import time
from functools import lru_cache
from pathlib import Path
from typing import Protocol

from app.core.config import get_settings


PUBLIC_PREFIXES = ("listings/",)


def is_public(key: str) -> bool:
    return key.startswith(PUBLIC_PREFIXES)


def _signing_key() -> bytes:
    # JWT kalitidan alohida maqsad uchun hosila kalit: bitta kalit ikki xil ishda ishlatilmasin.
    return hmac.new(get_settings().jwt_secret.encode(), b"rentplay-file-urls", hashlib.sha256).digest()


def sign(key: str, expires: int) -> str:
    digest = hmac.new(_signing_key(), f"{key}\n{expires}".encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(digest).decode().rstrip("=")


def verify(key: str, expires: int, signature: str) -> bool:
    if expires < time.time():
        return False
    return hmac.compare_digest(sign(key, expires), signature)  # vaqt bo'yicha teng solishtirish


class Storage(Protocol):
    async def save(self, key: str, data: bytes, content_type: str) -> None: ...
    async def delete(self, key: str) -> None: ...
    async def read(self, key: str) -> bytes | None: ...
    def url(self, key: str) -> str: ...


class LocalStorage:
    def __init__(self, root: str | Path, base_url: str):
        self.root = Path(root).resolve()
        self.base_url = base_url.rstrip("/")

    def _path(self, key: str) -> Path:
        path = (self.root / key).resolve()
        # Ikkinchi himoya qatlami: kalit qanday bo'lmasin, fayl root'dan tashqariga chiqmasin.
        if not path.is_relative_to(self.root):
            raise ValueError(f"Noto'g'ri storage kaliti: {key}")
        return path

    async def save(self, key: str, data: bytes, content_type: str) -> None:
        path = self._path(key)

        def write() -> None:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)

        # Disk bilan ishlash "bloklovchi" amal: alohida thread'da bajariladi,
        # shunda server shu paytda boshqa so'rovlarga javob berishda davom etadi.
        await asyncio.to_thread(write)

    async def delete(self, key: str) -> None:
        await asyncio.to_thread(self._path(key).unlink, missing_ok=True)

    async def read(self, key: str) -> bytes | None:
        path = self._path(key)
        return await asyncio.to_thread(path.read_bytes) if path.is_file() else None

    def url(self, key: str) -> str:
        if is_public(key):
            return f"{self.base_url}/{key}"
        settings = get_settings()
        expires = int(time.time()) + settings.file_url_ttl_seconds
        return f"{settings.files_base_url.rstrip('/')}/{key}?exp={expires}&sig={sign(key, expires)}"


@lru_cache
def get_storage() -> Storage:
    settings = get_settings()
    return LocalStorage(settings.media_root, settings.media_base_url)
