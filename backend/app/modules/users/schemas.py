"""Foydalanuvchi ma'lumotlarini API orqali qabul qilish va qaytarish shakllari.

Model (DB) va schema (API) ataylab alohida: masalan `password_hash`
modelda bor, lekin hech bir schemada yo'q — u hech qachon javobga
tushmaydi. Bir foydalanuvchining o'ziga (UserOut) va boshqalarga
(PublicUserOut) ko'rinadigan ma'lumotlar ham har xil.
"""

import uuid
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints, model_validator

from app.modules.users.models import Role, User, UserStatus

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]


class UserOut(BaseModel):
    """Foydalanuvchining o'zi ko'radigan to'liq profil."""

    id: uuid.UUID
    phone: str
    first_name: str
    last_name: str
    status: UserStatus
    roles: list[Role]
    phone_verified: bool
    has_password: bool
    created_at: datetime

    @classmethod
    def from_user(cls, user: User) -> "UserOut":
        return cls(
            id=user.id,
            phone=user.phone,
            first_name=user.first_name,
            last_name=user.last_name,
            status=user.status,
            roles=user.role_names,
            phone_verified=user.phone_verified_at is not None,
            has_password=user.password_hash is not None,
            created_at=user.created_at,
        )


class PublicUserOut(BaseModel):
    """Boshqa foydalanuvchilarga ko'rinadigan profil (masalan, e'lon egasi).

    Telefon raqami YO'Q: P2P platformada kontakt faqat bron tasdiqlangandan
    keyin ochiladi, aks holda odamlar platformani chetlab o'tib to'g'ridan-
    to'g'ri kelishadi (komissiya yo'qoladi, himoya ham yo'qoladi).
    Familiya ham to'liq emas — "Suxrob S." (shaxsiy ma'lumotni minimallashtirish).
    """

    id: uuid.UUID
    first_name: str
    last_name_initial: str
    is_host: bool
    phone_verified: bool
    member_since: datetime

    @classmethod
    def from_user(cls, user: User) -> "PublicUserOut":
        return cls(
            id=user.id,
            first_name=user.first_name,
            last_name_initial=user.last_name[:1] + "." if user.last_name else "",
            is_host=user.has_role(Role.HOST),
            phone_verified=user.phone_verified_at is not None,
            member_since=user.created_at,
        )


class UserUpdateIn(BaseModel):
    """PATCH: faqat yuborilgan maydonlar o'zgaradi.

    Telefon bu yerda yo'q: uni almashtirish yangi raqamni OTP bilan
    tasdiqlashni talab qiladi — bu alohida oqim bo'ladi.
    """

    first_name: Name | None = None
    last_name: Name | None = None

    @model_validator(mode="after")
    def at_least_one(self) -> "UserUpdateIn":
        if not self.model_fields_set:
            raise ValueError("Kamida bitta maydon yuborilishi kerak")
        return self


class ChangePasswordIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)
