"""Yopiq fayllarni berish: imzolangan havola bo'yicha (core/storage.py)."""

from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response

from app.core.exceptions import AppError
from app.core.storage import Storage, get_storage, is_public, verify

router = APIRouter(tags=["files"])


class LinkInvalid(AppError):
    status_code = 403
    code = "LINK_INVALID"


@router.get("/files/{key:path}", include_in_schema=False)
async def private_file(key: str, storage: Annotated[Storage, Depends(get_storage)],
                       exp: Annotated[int, Query()], sig: Annotated[str, Query(max_length=100)]):
    # Ochiq fayllar bu yo'ldan berilmaydi; imzo noto'g'ri yoki muddati o'tgan — ruxsat yo'q.
    # Sabab aytilmaydi ("muddati o'tdi" va "soxta" bir xil javob) — ilova shunchaki yangi havola oladi.
    if is_public(key) or not verify(key, exp, sig):
        raise LinkInvalid("Havola yaroqsiz yoki muddati o'tgan")
    try:
        data = await storage.read(key)
    except ValueError:  # root'dan tashqariga chiqishga urinish
        data = None
    if data is None:
        raise LinkInvalid("Havola yaroqsiz yoki muddati o'tgan")
    return Response(data, media_type="image/webp", headers={
        # Faqat shu brauzer keshi (umumiy proxy/CDN emas) va havola muddatidan oshmasin.
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
    })
