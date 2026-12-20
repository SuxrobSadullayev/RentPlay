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
    first_name: Mapped[str] = mapped_column(String(60))
    last_name: Mapped[str] = mapped_column(String(60))
    # Parolning o'zi hech qachon saqlanmaydi, faqat argon2 hash.
    # NULL bo'lishi mumkin: TZ 7.2 bo'yicha faqat OTP bilan kiradiganlar ham bor.
    password_hash: Mapped[str | None] = mapped_column(String(255))
    # TZ 7.1: foydalanish shartlariga rozilik — qachon rozi bo'lgani huquqiy dalil.
    terms_accepted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    status: Mapped[UserStatus] = mapped_column(
        Enum(UserStatus, native_enum=False, length=20), default=UserStatus.ACTIVE
    )
    phone_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    @property
    def role_names(self) -> list[Role]:
        return sorted(r.role for r in self.roles)

    @property
    def is_active(self) -> bool:
        return self.status == UserStatus.ACTIVE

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
