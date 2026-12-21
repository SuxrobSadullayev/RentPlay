"""URL uchun slug yasash: "PS5 Slim, ideal holatda!" → "ps5-slim-ideal-holatda-k3x9q2".

E'lon URL'i `/listing/[slug]` (TZ 6). Slug'da faqat lotin harflari, raqamlar
va "-" bo'ladi. Kirill harflari lotinga o'giriladi (rus/o'zbek kirill sarlavhalar uchun).

Oxiridagi tasodifiy qism ikki narsani hal qiladi:
- Bir xil sarlavhali ikki e'lon to'qnashmaydi ("PS5 ijaraga" juda ko'p bo'ladi).
- Slug'dan boshqa e'lonlarni taxmin qilib bo'lmaydi.
"""

import re
import secrets
import string

_CYRILLIC = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "yo", "ж": "j",
    "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m", "н": "n", "о": "o",
    "п": "p", "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f", "х": "x", "ц": "ts",
    "ч": "ch", "ш": "sh", "щ": "sh", "ъ": "", "ы": "i", "ь": "", "э": "e", "ю": "yu",
    "я": "ya", "ў": "o", "қ": "q", "ғ": "g", "ҳ": "h",
}
_ALPHABET = string.ascii_lowercase + string.digits


def slugify(text: str, max_length: int = 60) -> str:
    text = "".join(_CYRILLIC.get(ch, ch) for ch in text.lower())
    text = re.sub(r"[^a-z0-9]+", "-", text).strip("-")
    return text[:max_length].rstrip("-")


def unique_slug(text: str) -> str:
    suffix = "".join(secrets.choice(_ALPHABET) for _ in range(6))
    base = slugify(text)
    return f"{base}-{suffix}" if base else suffix
