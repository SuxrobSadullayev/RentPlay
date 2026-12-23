"""FastAPI dependency'lari: "bu so'rovni kim yubordi?".

Himoyalangan endpoint'ga `current_user: CurrentUser` argumenti
qo'shiladi xolos — token tekshiruvi avtomatik shu yerda bajariladi.
Token yo'q yoki yaroqsiz bo'lsa, endpoint umuman ishga tushmaydi.
"""

import uuid
from dataclasses import dataclass
from typing import Annotated

import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_session
from app.core.exceptions import Forbidden, NotAuthenticated
from app.core.security import decode_token
from app.core.sms import SmsSender, get_sms_sender
from app.modules.auth.models import AuthSession
from app.modules.auth.service import AuthService
from app.modules.telegram.client import TelegramClient, get_telegram
from app.modules.users.models import Role, User

DbSession = Annotated[AsyncSession, Depends(get_session)]

# auto_error=False: token bo'lmasa FastAPI'ning standart 403 javobi emas,
# bizning 401 formatdagi xatomiz qaytsin.
_bearer = HTTPBearer(auto_error=False)


def get_auth_service(
    db: DbSession,
    sms: Annotated[SmsSender, Depends(get_sms_sender)],
    telegram: Annotated[TelegramClient | None, Depends(get_telegram)],
) -> AuthService:
    # SMS sender va Telegram klienti ham dependency: testlarda ularni soxtasiga almashtirish oson.
    return AuthService(db, get_settings(), sms, telegram)


@dataclass
class AuthContext:
    user: User
    session_id: uuid.UUID


async def get_auth_context(
    db: DbSession,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> AuthContext:
    if credentials is None:
        raise NotAuthenticated("Avtorizatsiya talab qilinadi")
    return await authenticate_token(db, credentials.credentials)


async def authenticate_token(db: AsyncSession, token: str, token_type: str = "access") -> AuthContext:
    """Token → foydalanuvchi. HTTP so'rovlar ham, WebSocket ham shu bitta tekshiruvdan o'tadi.

    `token_type="ws"` — WebSocket chiptasi (security.create_ws_ticket); sessiya tekshiruvi bir xil.
    """
    try:
        payload = decode_token(token, token_type)
        user_id = uuid.UUID(payload["sub"])
        session_id = uuid.UUID(payload["sid"])
    except (jwt.PyJWTError, ValueError):
        raise NotAuthenticated("Token yaroqsiz yoki muddati o'tgan", code="INVALID_TOKEN")

    # JWT o'zi bazaga murojaatsiz tekshiriladi, lekin logout'dan keyin ham u
    # muddati tugaguncha (15 daqiqa) ishlayverardi. Sessiyani tekshirish shuni yopadi:
    # har so'rovda bitta tez qo'shimcha so'rov evaziga logout darhol kuchga kiradi.
    auth_session = await db.get(AuthSession, session_id)
    if auth_session is None or auth_session.revoked_at is not None or auth_session.user_id != user_id:
        raise NotAuthenticated("Sessiya tugagan. Qayta kiring", code="SESSION_REVOKED")

    user = await db.get(User, user_id)
    if user is None or not user.is_active:
        raise Forbidden("Akkaunt bloklangan yoki o'chirilgan", code="ACCOUNT_INACTIVE")
    return AuthContext(user=user, session_id=session_id)


async def get_current_user(ctx: Annotated[AuthContext, Depends(get_auth_context)]) -> User:
    return ctx.user


CurrentUser = Annotated[User, Depends(get_current_user)]
CurrentAuth = Annotated[AuthContext, Depends(get_auth_context)]


def require_roles(*allowed: Role):
    """RBAC (TZ 21.2): `Depends(require_roles(Role.ADMIN))` — faqat adminlar uchun."""

    async def checker(user: CurrentUser) -> User:
        if not set(user.role_names) & set(allowed):
            raise Forbidden("Bu amal uchun huquqingiz yo'q")
        return user

    return checker
