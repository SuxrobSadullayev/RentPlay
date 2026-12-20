"""O'zbekiston telefon raqamini yagona formatga keltirish.

Foydalanuvchi "+998 90 123-45-67", "998901234567" yoki "901234567"
deb yozishi mumkin. Bazada esa doim bitta format bo'lishi shart
("+998901234567"), aks holda bitta raqam ikki xil yozilib, "telefon
unique" qoidasi aylanib o'tiladi (TZ 21.5 — ko'p akkaunt).
"""

import re
from typing import Annotated

from pydantic import AfterValidator


def normalize_uz_phone(value: str) -> str:
    digits = re.sub(r"[\s\-()+]", "", value)
    if not digits.isdigit():
        raise ValueError("Telefon raqamida faqat raqamlar bo'lishi kerak")
    if len(digits) == 9:
        digits = "998" + digits
    if len(digits) != 12 or not digits.startswith("998"):
        raise ValueError("Telefon raqami +998XXXXXXXXX formatida bo'lishi kerak")
    return "+" + digits


Phone = Annotated[str, AfterValidator(normalize_uz_phone)]
