"""Foydalanuvchi jadvallari (TZ 2-bo'lim va 17-bo'lim).

Bitta odam bir vaqtda ham Renter, ham Host bo'lishi mumkin. Shuning
uchun rol `users` jadvalidagi bitta ustun emas, alohida `user_roles`
jadvali (bir foydalanuvchida bir nechta rol).
"""

import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin


class UserStatus(enum.StrEnum):
    ACTIVE = "ACTIVE"
    BLOCKED = "BLOCKED"  # admin tomonidan bloklangan
    DELETED = "DELETED"  # soft delete: qator qoladi, bronlar tarixi buzilmaydi


class Role(enum.StrEnum):
    RENTER = "RENTER"
    HOST = "HOST"
    ADMIN = "ADMIN"
    SUPER_ADMIN = "SUPER_ADMIN"


class User(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "users"

    # +998XXXXXXXXX formatida saqlanadi. TZ: telefon raqami unique.
    phone: Mapped[str] = mapped_column(String(13), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(120))
    # Parolning o'zi hech qachon saqlanmaydi, faqat hash (3-bosqich).
    password_hash: Mapped[str] = mapped_column(String(255))
    status: Mapped[UserStatus] = mapped_column(
        Enum(UserStatus, native_enum=False, length=20), default=UserStatus.ACTIVE
    )
    phone_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    roles: Mapped[list["UserRole"]] = relationship(
        back_populates="user", cascade="all, delete-orphan", lazy="selectin"
    )


class UserRole(TimestampMixin, Base):
    __tablename__ = "user_roles"

    # Ikki ustunli primary key: bir foydalanuvchiga bitta rol ikki marta berilmaydi.
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    role: Mapped[Role] = mapped_column(
        Enum(Role, native_enum=False, length=20), primary_key=True
    )

    user: Mapped[User] = relationship(back_populates="roles")
