"""Tizim endpoint'lari: server va baza holatini tekshirish."""

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_session

router = APIRouter(tags=["system"])


@router.get("/health")
async def health(session: Annotated[AsyncSession, Depends(get_session)]) -> dict[str, str]:
    """Server ishlayaptimi va bazaga ulana oladimi?"""
    await session.execute(text("SELECT 1"))
    return {"status": "ok", "database": "ok"}
