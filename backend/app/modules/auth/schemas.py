"""Auth endpoint'larining kirish va chiqish ma'lumotlari.

Pydantic har bir so'rovni endpoint'ga yetib kelmasdan tekshiradi:
noto'g'ri telefon, qisqa parol yoki yo'q maydon bo'lsa, avtomatik
422 javob qaytadi va bizning kodimiz umuman ishlamaydi.
"""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, field_validator

from app.core.phone import Phone
from app.modules.auth.models import OtpPurpose
from app.modules.users.schemas import UserOut

# Qayta ishlatiladigan maydon turlari: qoida bir joyda yoziladi.
OtpCodeStr = Annotated[str, Field(pattern=r"^\d{4,8}$", examples=["123456"])]
Password = Annotated[str, Field(min_length=8, max_length=128)]


class SendOtpIn(BaseModel):
    phone: Phone = Field(examples=["+998901234567"])
    purpose: OtpPurpose


class SendOtpOut(BaseModel):
    expires_in: int  # soniya
    resend_in: int  # qancha soniyadan keyin qayta so'rash mumkin
    # telegram — kod botga yuborildi; sms — SMS; telegram_link — raqam botga ulanmagan: `telegram_url`ni ochib,
    # botda «Raqamni yuborish» bosilsa, kod o'sha yerga keladi.
    channel: Literal["telegram", "sms", "telegram_link"]
    telegram_url: str | None = None


class RegisterIn(BaseModel):
    first_name: str = Field(min_length=1, max_length=60)
    last_name: str = Field(min_length=1, max_length=60)
    phone: Phone
    code: OtpCodeStr
    password: Password | None = None  # ixtiyoriy: faqat OTP bilan kirish ham mumkin
    accept_terms: Literal[True]  # TZ 7.1: rozilik majburiy, False bo'lsa 422

    @field_validator("first_name", "last_name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Bo'sh bo'lishi mumkin emas")
        return v


class OtpLoginIn(BaseModel):
    phone: Phone
    code: OtpCodeStr


class PasswordLoginIn(BaseModel):
    phone: Phone
    password: str = Field(min_length=1, max_length=128)


class ResetPasswordIn(BaseModel):
    phone: Phone
    code: OtpCodeStr
    new_password: Password


class RefreshIn(BaseModel):
    refresh_token: str = Field(min_length=20, max_length=200)


class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    token_type: Literal["bearer"] = "bearer"
    expires_in: int  # access token necha soniya amal qiladi


class WsTicketOut(BaseModel):
    ticket: str
    expires_in: int


class AuthOut(TokenPair):
    user: UserOut


class SessionOut(BaseModel):
    """Foydalanuvchi o'zi qaysi qurilmalarda kirganini ko'radi."""

    id: uuid.UUID
    user_agent: str | None
    ip_address: str | None
    created_at: datetime  # qachon kirgan
    updated_at: datetime  # oxirgi marta token yangilangan
    is_current: bool  # shu so'rovni yuborayotgan qurilma
