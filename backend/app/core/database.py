"""Ma'lumotlar bazasi ulanishi va barcha modellar uchun umumiy asos.

- engine        — PostgreSQL bilan ulanishlar hovuzi (connection pool).
- SessionLocal  — har bir so'rov uchun alohida "suhbat" (session) yaratadi.
- Base          — barcha jadval-modellar shu klassdan meros oladi.
- get_session   — FastAPI dependency: endpoint'ga session beradi va
                  so'rov tugagach uni yopadi.
"""

import uuid
from collections.abc import AsyncIterator
from datetime import datetime

from sqlalchemy import DateTime, MetaData, func
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy.pool import NullPool

from app.core.config import get_settings

# Constraint'larga bir xil nom berish qoidasi. Alembic migratsiyalarida
# indeks/constraint'ni nomi bo'yicha o'chirish va o'zgartirish uchun kerak.
NAMING_CONVENTION = {
    "ix": "ix_%(column_0_label)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)


class UUIDPrimaryKeyMixin:
    """TZ 17.2: har bir jadvalda UUID primary key."""

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)


class TimestampMixin:
    """TZ 17.2: created_at va updated_at. Vaqtni DB serveri qo'yadi."""

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


_settings = get_settings()
# Testlarda pool o'chiriladi: har bir test o'z event loop'ida ishlaydi,
# eski loop'da ochilgan ulanishni boshqa loop'da ishlatib bo'lmaydi.
engine = create_async_engine(
    _settings.database_url,
    pool_pre_ping=True,
    **({"poolclass": NullPool} if _settings.app_env == "test" else {}),
)
SessionLocal = async_sessionmaker(engine, expire_on_commit=False)


async def get_session() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        yield session
