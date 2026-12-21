"""Fayl saqlash joyi (storage) — almashtiriladigan qilib.

Qolgan kod "fayl qayerda turadi?" deb bilmaydi. U faqat uchta amalni chaqiradi:
    save(key, data, content_type)   — saqlash
    delete(key)                     — o'chirish
    url(key)                        — brauzer uchun manzil

`key` — fayl nomi emas, ichki kalit, masalan `listings/<listing_id>/<uuid>.webp`.
U hech qachon foydalanuvchi yuborgan fayl nomidan yasalmaydi: "../../etc/passwd"
kabi nomlar bilan serverdagi boshqa fayllarni ezib yuborish (path traversal) imkonsiz.

Hozir: LocalStorage (development uchun kompyuter diski).
Keyin: S3Storage — xuddi shu uchta metod bilan. Service kodi o'zgarmaydi,
faqat `get_storage()` boshqa klass qaytaradi.
"""

import asyncio
from functools import lru_cache
from pathlib import Path
from typing import Protocol

from app.core.config import get_settings


class Storage(Protocol):
    async def save(self, key: str, data: bytes, content_type: str) -> None: ...
    async def delete(self, key: str) -> None: ...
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

    def url(self, key: str) -> str:
        return f"{self.base_url}/{key}"


@lru_cache
def get_storage() -> Storage:
    settings = get_settings()
    return LocalStorage(settings.media_root, settings.media_base_url)
