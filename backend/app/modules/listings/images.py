"""Yuklangan rasmni tekshirish va qayta ishlash (TZ 8.2).

Foydalanuvchi yuborgan faylga HECH QACHON ishonilmaydi:
- Fayl nomi (`photo.jpg`) va brauzer aytgan tip (`image/jpeg`) — yolg'on bo'lishi mumkin.
  Tip faylning ICHIDAGI baytlardan aniqlanadi (Pillow "magic bytes" ni o'qiydi).
- Rasm har doim QAYTA KODLANADI (re-encode) va WebP sifatida saqlanadi. Bu bir yo'la:
  * EXIF metama'lumotni o'chiradi — telefon rasmlarida GPS koordinata bo'ladi,
    ya'ni host uyining ANIQ joyi. TZ 6.4 manzilni yashiradi, rasm uni oshkor qilmasin.
  * Rasm ichiga yashirilgan boshqa narsalarni (masalan, "rasm + skript" fayllarni) yo'q qiladi:
    saqlanadigan fayl — faqat piksellardan qayta yasalgan toza rasm.
  * Hajmni kichraytiradi (WebP ~30% yengil, katta rasm 2000px gacha kichraytiriladi).
- "Decompression bomb": 50 KB'lik PNG ochilganda 50 000 x 50 000 piksel bo'lib, serverning
  xotirasini tugatishi mumkin. Piksellar soni rasm ochilishidan OLDIN, sarlavhadan tekshiriladi.
"""

import io
from dataclasses import dataclass

from PIL import Image, ImageOps, UnidentifiedImageError

from app.core.exceptions import AppError

ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}  # TZ 8.2
MAX_PIXELS = 40_000_000  # ~ 8000 x 5000; zamonaviy telefon kamerasidan ham katta
WEBP_QUALITY = 85


class InvalidImage(AppError):
    code = "INVALID_IMAGE"


@dataclass
class ProcessedImage:
    data: bytes
    width: int
    height: int


def process_image(raw: bytes, max_side: int) -> ProcessedImage:
    """Sinxron (CPU ishi): service uni `asyncio.to_thread` orqali chaqiradi."""
    try:
        # open() faqat sarlavhani o'qiydi — piksellar hali xotiraga yuklanmagan.
        with Image.open(io.BytesIO(raw)) as img:
            if img.format not in ALLOWED_FORMATS:
                raise InvalidImage("Faqat JPG, PNG yoki WebP rasm yuklash mumkin")
            if img.width * img.height > MAX_PIXELS:
                raise InvalidImage("Rasm o'lchami juda katta")
            img.load()  # endi piksellar o'qiladi; buzilgan fayl shu yerda xato beradi
            # Telefon rasmni "yon tomonga" saqlab, EXIF'da "90° bur" deb yozadi.
            # EXIF o'chirilishidan oldin burilish piksellarning o'ziga qo'llanadi.
            img = ImageOps.exif_transpose(img)
            has_alpha = img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)
            img = img.convert("RGBA" if has_alpha else "RGB")
            img.thumbnail((max_side, max_side))  # nisbatni saqlab kichraytiradi, kattalashtirmaydi

            out = io.BytesIO()
            # exif= berilmagan: metama'lumot yangi faylga o'tmaydi.
            img.save(out, "WEBP", quality=WEBP_QUALITY, method=4)
            return ProcessedImage(data=out.getvalue(), width=img.width, height=img.height)
    except InvalidImage:
        raise
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise InvalidImage("Fayl rasm emas yoki buzilgan")
