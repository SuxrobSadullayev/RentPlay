""""Bugun" qaysi kun? — har doim Toshkent vaqti bo'yicha.

Server UTC'da ishlaydi. Toshkentda 1-yanvar soat 03:00 bo'lganda UTC'da hali
31-dekabr 22:00. Agar `date.today()` (server vaqti) ishlatilsa, tunda host
"bugun"ni band qila olmay yoki o'tgan kunni bron qilib qo'yishi mumkin edi.
Sana bilan bog'liq barcha biznes qoidalar shu funksiyadan foydalanadi.
"""

from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.core.config import get_settings


def today() -> date:
    return datetime.now(tz()).date()


def end_of_day(day: date) -> datetime:
    """Shu kunning oxiri = keyingi kunning 00:00 (Toshkent vaqti), UTC'da."""
    return datetime.combine(day + timedelta(days=1), time.min, tzinfo=tz()).astimezone(UTC)


def tz() -> ZoneInfo:
    """Biznes vaqt zonasi (sanani vaqt oralig'iga aylantirishda kerak)."""
    return ZoneInfo(get_settings().app_timezone)
