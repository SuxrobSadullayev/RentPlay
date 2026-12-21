""""Bugun" qaysi kun? — har doim Toshkent vaqti bo'yicha.

Server UTC'da ishlaydi. Toshkentda 1-yanvar soat 03:00 bo'lganda UTC'da hali
31-dekabr 22:00. Agar `date.today()` (server vaqti) ishlatilsa, tunda host
"bugun"ni band qila olmay yoki o'tgan kunni bron qilib qo'yishi mumkin edi.
Sana bilan bog'liq barcha biznes qoidalar shu funksiyadan foydalanadi.
"""

from datetime import date, datetime
from zoneinfo import ZoneInfo

from app.core.config import get_settings


def today() -> date:
    return datetime.now(tz()).date()


def tz() -> ZoneInfo:
    """Biznes vaqt zonasi (sanani vaqt oralig'iga aylantirishda kerak)."""
    return ZoneInfo(get_settings().app_timezone)
