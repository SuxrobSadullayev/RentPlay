"""Auth jadvallari: OTP kodlar va login sessiyalari (refresh tokenlar)."""

import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, Index, SmallInteger, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin


class OtpPurpose(enum.StrEnum):
    REGISTER = "REGISTER"
    LOGIN = "LOGIN"
    RESET_PASSWORD = "RESET_PASSWORD"


class OtpCode(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Yuborilgan har bir SMS kod.

    Kodning o'zi emas, faqat HMAC hash saqlanadi. `purpose` kodni bitta
    maqsadga bog'laydi: ro'yxatdan o'tish uchun kelgan kod bilan parolni
    tiklab bo'lmaydi.
    """

    __tablename__ = "otp_codes"
    __table_args__ = (Index("ix_otp_codes_phone_purpose_created", "phone", "purpose", "created_at"),)

    phone: Mapped[str] = mapped_column(String(13))
    purpose: Mapped[OtpPurpose] = mapped_column(Enum(OtpPurpose, native_enum=False, length=20))
    code_hash: Mapped[str] = mapped_column(String(64))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    attempts: Mapped[int] = mapped_column(SmallInteger, default=0)
    consumed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AuthSession(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Bitta qurilmadagi login sessiyasi (TZ 7.4 "Session management").

    Refresh token har ishlatilganda yangisiga almashadi (rotation,
    TZ 21.1), lekin sessiya `id`si o'zgarmaydi. Shuning uchun:
      - logout = sessiyani `revoked_at` bilan yopish;
      - eski (allaqachon almashtirilgan) token qayta kelsa, demak u
        o'g'irlangan — butun sessiya yopiladi.
    """

    __tablename__ = "auth_sessions"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    refresh_token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    # Oxirgi almashtirilgan token: qayta ishlatilsa, o'g'irlik belgisi.
    previous_token_hash: Mapped[str | None] = mapped_column(String(64), index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    user_agent: Mapped[str | None] = mapped_column(String(255))
    ip_address: Mapped[str | None] = mapped_column(String(45))
