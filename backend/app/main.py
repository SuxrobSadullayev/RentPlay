"""RentPlay backend — kirish nuqtasi (entry point).

Uvicorn aynan shu `app` obyektini topib, HTTP so'rovlarni unga uzatadi:

    uvicorn app.main:app --reload
"""

import asyncio
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api.router import api_router
from app.core.config import get_settings
from app.core.exceptions import register_exception_handlers
from app.core.middleware import SecurityMiddleware
from app.core.redis import get_redis
from app.modules.messaging.hub import hub

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Ishga tushish va to'xtash. Redis bo'lsa — chat hub kanalini tinglash (har bir worker'da)."""
    redis = get_redis()
    listener = None
    if redis is not None:
        hub.attach_redis(redis)
        listener = asyncio.create_task(hub.listen())
    yield
    if listener is not None:
        listener.cancel()
        with suppress(asyncio.CancelledError):
            await listener
        await redis.aclose()


app = FastAPI(
    lifespan=lifespan,
    title="RentPlay API",
    version="0.1.0",
    description="PlayStation ijarasi uchun P2P marketplace backend'i",
    # Production'da API hujjatlari (Swagger) ochiq turmaydi: hujum uchun tayyor xarita bermaymiz.
    docs_url=None if settings.app_env == "production" else "/docs",
    redoc_url=None if settings.app_env == "production" else "/redoc",
    openapi_url=None if settings.app_env == "production" else "/openapi.json",
)
register_exception_handlers(app)
app.add_middleware(
    CORSMiddleware,
    # Faqat o'z frontend'imiz brauzerdan API'ga murojaat qila oladi ("*" emas).
    allow_origins=[o.strip() for o in settings.cors_origins.split(",") if o.strip()],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)
app.add_middleware(SecurityMiddleware)
app.include_router(api_router, prefix=settings.api_prefix)

# Development'da OCHIQ rasmlarni (faqat listings/) shu server o'zi beradi: /media/listings/...
# Yopiq fayllar (topshirish, nizo, chat) bu yerdan berilmaydi — faqat imzolangan /api/v1/files/...
# Production'da ochiq rasmlarni nginx (keyin S3/CDN) beradi — API serveri bunga vaqt sarflamaydi.
if settings.app_env in ("development", "test"):
    public_dir = Path(settings.media_root) / "listings"
    public_dir.mkdir(parents=True, exist_ok=True)
    app.mount("/media/listings", StaticFiles(directory=public_dir), name="media")
