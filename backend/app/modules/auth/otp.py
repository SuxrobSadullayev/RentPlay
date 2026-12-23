"""Tasdiqlash kodini (OTP) yaratish — `AuthService` va Telegram bot uchun umumiy.

Kodning o'zi bazada saqlanmaydi (faqat HMAC hash). Shuning uchun kodni keyinroq "qayta yuborib" bo'lmaydi:
Telegram bot raqam ulanganda kutib turgan so'rov uchun YANGI kod yaratadi (`telegram/service.py`).
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import security
from app.core.config import Settings
from app.modules.auth.models import OtpCode, OtpPurpose

# Eskiz'da shu matnga mos shablon tasdiqlangan bo'lishi kerak (core/sms.py) — o'zgartirsangiz, ikkalasini birga.
SMS_TEXT = "RentPlay tasdiqlash kodi: {code}. Hech kimga bermang!"


async def issue_otp(db: AsyncSession, settings: Settings, phone: str, purpose: OtpPurpose) -> str:
    """Yangi kod. Oldingi ishlatilmagan kodlar bekor qilinadi — faqat oxirgisi ishlaydi. Commit qilmaydi."""
    now = datetime.now(UTC)
    await db.execute(
        update(OtpCode)
        .where(OtpCode.phone == phone, OtpCode.purpose == purpose, OtpCode.consumed_at.is_(None))
        .values(consumed_at=now)
    )
    code = security.generate_otp(settings.otp_length)
    db.add(
        OtpCode(
            phone=phone,
            purpose=purpose,
            code_hash=security.hash_token(code),
            expires_at=now + timedelta(minutes=settings.otp_ttl_minutes),
        )
    )
    return code
