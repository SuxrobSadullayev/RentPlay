"""To'lovgacha chatda kontaktlarni yashirish.

Kontaktlar (telefon, aniq manzil) faqat to'lovdan keyin ochiladi (bookings/schemas.py).
Agar chatda "+998 90 123 45 67 ga qo'ng'iroq qiling" deb yozish mumkin bo'lsa, bu qoida
bekorga bo'lardi: tomonlar platformani chetlab o'tib, naqd kelishib olishardi.

Shuning uchun to'lovgacha xabardagi telefon raqami, karta raqami, email, @username va
messenjer havolalari "[kontakt yashirildi]" bilan almashtiriladi.

Cheklov (halol aytamiz): "nol to'qqiz nol..." kabi so'z bilan yozilgan raqamni
regex ushlay olmaydi. Bu — himoyaning birinchi qatlami; ikkinchisi — shikoyat va admin.
"""

import re

PLACEHOLDER = "[kontakt yashirildi]"

_PATTERNS = [
    # 9 va undan ko'p raqam (orasida bo'sh joy, chiziqcha, qavs bo'lishi mumkin):
    # telefon (+998 90 123-45-67, 901234567) va karta raqamlari. Narxlar ("150 000") kamroq raqamli.
    re.compile(r"\+?\d(?:[\s\-().]*\d){8,}"),
    # Messenjer va ijtimoiy tarmoq havolalari.
    re.compile(r"(?:https?://)?(?:www\.)?(?:t\.me|telegram\.me|wa\.me|instagram\.com)/\S+", re.IGNORECASE),
    # Email.
    re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+"),
    # @username (Telegram, Instagram). Email ichidagi @ emas: oldidan harf/raqam bo'lmasin.
    re.compile(r"(?<![\w.])@[A-Za-z][A-Za-z0-9_]{3,}"),
]


def mask_contacts(text: str) -> tuple[str, bool]:
    """(yangi matn, nimadir yashirildimi)."""
    masked = text
    for pattern in _PATTERNS:
        masked = pattern.sub(PLACEHOLDER, masked)
    return masked, masked != text
