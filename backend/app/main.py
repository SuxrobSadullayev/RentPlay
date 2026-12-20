"""RentPlay backend — kirish nuqtasi (entry point).

Uvicorn aynan shu `app` obyektini topib, HTTP so'rovlarni unga uzatadi:

    uvicorn app.main:app --reload
"""

from fastapi import FastAPI

from app.api.router import api_router
from app.core.config import get_settings

settings = get_settings()

app = FastAPI(
    title="RentPlay API",
    version="0.1.0",
    description="PlayStation ijarasi uchun P2P marketplace backend'i",
)
app.include_router(api_router, prefix=settings.api_prefix)
