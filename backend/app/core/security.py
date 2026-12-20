"""Kriptografik yordamchilar: parol hash, JWT, tasodifiy tokenlar.

Bu yerda faqat "toza" funksiyalar bor — ular bazani bilmaydi.
Biznes qoidalar (kim qachon login qila oladi) auth/service.py'da.
"""

import hashlib
import hmac
import secrets
import uuid
from datetime import UTC, datetime, timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

from app.core.config import get_settings

# Argon2id — hozirgi tavsiya etilgan parol hash algoritmi. U ataylab
# sekin va ko'p xotira talab qiladi, shuning uchun o'g'irlangan
# hash'larni brute-force qilish juda qimmatga tushadi.
_password_hasher = PasswordHasher()


def hash_password(password: str) -> str:
    return _password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _password_hasher.verify(password_hash, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


# Foydalanuvchi topilmaganda ham parol tekshirgandek vaqt sarflash uchun
# (aks holda javob vaqtidan raqam ro'yxatdan o'tganini bilish mumkin).
DUMMY_PASSWORD_HASH = hash_password("dummy-password-for-timing")


def hash_token(token: str) -> str:
    """OTP va refresh token'larni bazada ochiq saqlamaslik uchun.

    Bu tokenlar tasodifiy va qisqa muddatli, shuning uchun sekin argon2
    shart emas — tez SHA-256 yetarli. Kalit (jwt_secret) qo'shilgan HMAC:
    baza o'g'irlansa ham 6 xonali OTP'larni oddiy sanab topib bo'lmaydi.
    """
    key = get_settings().jwt_secret.encode()
    return hmac.new(key, token.encode(), hashlib.sha256).hexdigest()


def generate_otp(length: int) -> str:
    # `random` emas, `secrets`: kriptografik jihatdan oldindan aytib bo'lmaydi.
    return "".join(secrets.choice("0123456789") for _ in range(length))


def generate_refresh_token() -> str:
    return secrets.token_urlsafe(48)


def create_access_token(user_id: uuid.UUID, session_id: uuid.UUID) -> str:
    settings = get_settings()
    now = datetime.now(UTC)
    payload = {
        "sub": str(user_id),  # kim
        "sid": str(session_id),  # qaysi sessiya (logout'da tekshiriladi)
        "iat": now,
        "exp": now + timedelta(minutes=settings.access_token_ttl_minutes),
        "type": "access",
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict:
    """Imzo va muddatni tekshiradi; yaroqsiz bo'lsa jwt.PyJWTError chiqadi."""
    settings = get_settings()
    payload = jwt.decode(
        token,
        settings.jwt_secret,
        algorithms=[settings.jwt_algorithm],  # faqat shu algoritm: "alg=none" hujumiga qarshi
        options={"require": ["sub", "sid", "exp", "type"]},
    )
    if payload["type"] != "access":
        raise jwt.InvalidTokenError("not an access token")
    return payload
