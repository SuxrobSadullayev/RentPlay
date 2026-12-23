"""Hisob sahifasi uchun: Telegram ulanganmi va uni uzish."""

from typing import Annotated

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel

from app.modules.auth.dependencies import CurrentUser, DbSession
from app.modules.telegram import service
from app.modules.telegram.client import TelegramClient, get_telegram

router = APIRouter(prefix="/users/me/telegram", tags=["telegram"])

Telegram = Annotated[TelegramClient | None, Depends(get_telegram)]


class TelegramStatusOut(BaseModel):
    available: bool  # bot sozlanganmi
    linked: bool  # shu foydalanuvchining raqami botga ulanganmi
    bot_url: str | None  # https://t.me/<bot> — ulash uchun


@router.get("", response_model=TelegramStatusOut)
async def telegram_status(user: CurrentUser, db: DbSession, tg: Telegram) -> TelegramStatusOut:
    s = await service.link_status(db, tg, user.phone)
    return TelegramStatusOut(available=s.available, linked=s.linked, bot_url=s.bot_url)


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
async def telegram_unlink(user: CurrentUser, db: DbSession) -> None:
    """Botdan uzish: kodlar va xabarnomalar endi Telegram'ga kelmaydi (botda raqamni qayta yuborib ulash mumkin)."""
    await service.unlink(db, user.phone)
