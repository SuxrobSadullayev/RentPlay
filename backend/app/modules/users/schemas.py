"""Foydalanuvchi ma'lumotlarini API orqali qaytarish shakli.

Model (DB) va schema (API) ataylab alohida: masalan `password_hash`
modelda bor, lekin schemada yo'q — u hech qachon javobga tushmaydi.
"""

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.modules.users.models import Role, UserStatus


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)  # SQLAlchemy obyektidan o'qiy oladi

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
    def from_user(cls, user) -> "UserOut":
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
