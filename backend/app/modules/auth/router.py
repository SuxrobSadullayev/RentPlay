"""Auth endpoint'lari (TZ 19.1).

Router "yupqa" bo'ladi: so'rovni qabul qiladi, service'ni chaqiradi,
javobni shakllantiradi. Hech qanday biznes qoida bu yerda emas.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Request, status

from app.core.security import WS_TICKET_TTL_SECONDS, create_ws_ticket
from app.modules.auth.dependencies import CurrentAuth, CurrentUser, get_auth_service
from app.modules.auth.schemas import (
    AuthOut,
    OtpLoginIn,
    PasswordLoginIn,
    RefreshIn,
    RegisterIn,
    ResetPasswordIn,
    SendOtpIn,
    SendOtpOut,
    SessionOut,
    TokenPair,
    WsTicketOut,
)
from app.modules.auth.service import AuthService, ClientInfo
from app.modules.users.schemas import UserOut

router = APIRouter(prefix="/auth", tags=["auth"])
Service = Annotated[AuthService, Depends(get_auth_service)]


def _client(request: Request) -> ClientInfo:
    return ClientInfo(
        user_agent=request.headers.get("user-agent"),
        ip_address=request.client.host if request.client else None,
    )


@router.post("/send-otp", response_model=SendOtpOut)
async def send_otp(data: SendOtpIn, request: Request, service: Service) -> SendOtpOut:
    """Tasdiqlash kodini yuborish (purpose: REGISTER | LOGIN | RESET_PASSWORD): Telegram bot yoki SMS orqali."""
    sent = await service.send_otp(data.phone, data.purpose, _client(request))
    return SendOtpOut(expires_in=sent.expires_in, resend_in=sent.resend_in, channel=sent.channel,
                      telegram_url=sent.telegram_url)


@router.post("/register", response_model=AuthOut, status_code=status.HTTP_201_CREATED)
async def register(data: RegisterIn, request: Request, service: Service) -> AuthOut:
    """Ro'yxatdan o'tish: avval send-otp(REGISTER), keyin shu kod bilan."""
    user, tokens = await service.register(data, _client(request))
    return AuthOut(**tokens.model_dump(), user=UserOut.from_user(user))


@router.post("/verify-otp", response_model=AuthOut)
async def login_with_otp(data: OtpLoginIn, request: Request, service: Service) -> AuthOut:
    """Telefon + OTP bilan kirish: avval send-otp(LOGIN)."""
    user, tokens = await service.login_with_otp(data.phone, data.code, _client(request))
    return AuthOut(**tokens.model_dump(), user=UserOut.from_user(user))


@router.post("/login", response_model=AuthOut)
async def login_with_password(data: PasswordLoginIn, request: Request, service: Service) -> AuthOut:
    """Telefon + parol bilan kirish."""
    user, tokens = await service.login_with_password(data.phone, data.password, _client(request))
    return AuthOut(**tokens.model_dump(), user=UserOut.from_user(user))


@router.post("/reset-password", status_code=status.HTTP_204_NO_CONTENT)
async def reset_password(data: ResetPasswordIn, service: Service) -> None:
    """Parolni tiklash: avval send-otp(RESET_PASSWORD). Barcha sessiyalar yopiladi."""
    await service.reset_password(data.phone, data.code, data.new_password)


@router.post("/refresh", response_model=TokenPair)
async def refresh(data: RefreshIn, service: Service) -> TokenPair:
    """Access token muddati tugaganda yangi juftlik olish. Eski refresh token yaroqsiz bo'ladi."""
    return await service.refresh(data.refresh_token)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(auth: CurrentAuth, service: Service) -> None:
    """Joriy qurilmadagi sessiyani yopish."""
    await service.logout(auth.session_id)


@router.post("/ws-ticket", response_model=WsTicketOut)
async def ws_ticket(auth: CurrentAuth) -> WsTicketOut:
    """WebSocket uchun 60 soniyalik chipta (veb-sayt token'ni JavaScript'ga bermaydi — security.py)."""
    return WsTicketOut(ticket=create_ws_ticket(auth.user.id, auth.session_id), expires_in=WS_TICKET_TTL_SECONDS)


@router.get("/me", response_model=UserOut)
async def me(user: CurrentUser) -> UserOut:
    """Token egasi kim?"""
    return UserOut.from_user(user)


@router.get("/sessions", response_model=list[SessionOut])
async def list_sessions(auth: CurrentAuth, service: Service) -> list[SessionOut]:
    """Faol sessiyalar (qurilmalar) ro'yxati."""
    sessions = await service.list_sessions(auth.user.id)
    return [
        SessionOut(
            id=s.id,
            user_agent=s.user_agent,
            ip_address=s.ip_address,
            created_at=s.created_at,
            updated_at=s.updated_at,
            is_current=s.id == auth.session_id,
        )
        for s in sessions
    ]


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_session(session_id: uuid.UUID, auth: CurrentAuth, service: Service) -> None:
    """Tanlangan qurilmadagi sessiyani yopish."""
    await service.revoke_session(auth.user.id, session_id)
