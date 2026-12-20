"""Ilova sozlamalari.

Sozlamalar koddan emas, muhit o'zgaruvchilaridan (yoki .env fayldan)
o'qiladi. Shunda bitta kod development, staging va production'da
turli bazalar va kalitlar bilan ishlaydi, maxfiy ma'lumotlar esa
git'ga tushmaydi.
"""

from functools import lru_cache
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: Literal["development", "test", "staging", "production"] = "development"
    database_url: str = "postgresql+asyncpg://postgres@localhost:5433/rentplay"
    api_prefix: str = "/api/v1"


@lru_cache
def get_settings() -> Settings:
    """Sozlamalarni bir marta o'qib, keyin keshdan qaytaradi."""
    return Settings()
