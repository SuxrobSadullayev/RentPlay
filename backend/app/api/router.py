"""Barcha modullarning router'larini bitta joyda yig'adi.

Yangi modul (listings, bookings, ...) qo'shilganda faqat shu yerga
bitta qator qo'shiladi; main.py o'zgarmaydi.
"""

from fastapi import APIRouter

from app.modules.auth.router import router as auth_router
from app.modules.system.router import router as system_router

api_router = APIRouter()
api_router.include_router(system_router)
api_router.include_router(auth_router)
