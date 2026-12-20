"""Foydalanuvchi o'z profili bilan qiladigan amallar."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import security
from app.core.exceptions import AppError, NotAuthenticated, NotFound
from app.modules.audit.service import record
from app.modules.auth.models import AuthSession
from app.modules.users.models import Role, User, UserRole
from app.modules.users.schemas import UserUpdateIn


class UserService:
    def __init__(self, session: AsyncSession):
        self.db = session

    async def update_profile(self, user: User, data: UserUpdateIn) -> User:
        # exclude_unset: faqat foydalanuvchi haqiqatan yuborgan maydonlar.
        # Busiz yuborilmagan maydon None bo'lib, ismni o'chirib yuborardi.
        for field, value in data.model_dump(exclude_unset=True).items():
            if value is not None:
                setattr(user, field, value)
        await self.db.commit()
        await self.db.refresh(user)
        return user

    async def change_password(
        self, user: User, current: str, new: str, keep_session_id: uuid.UUID
    ) -> None:
        if user.password_hash is None:
            # Faqat OTP bilan kiradigan foydalanuvchi: unda "joriy parol" yo'q.
            # Parolni faqat telefon orqali (reset-password) o'rnatadi — aks holda
            # o'g'irlangan access token bilan akkauntga doimiy parol qo'yib olish mumkin edi.
            raise AppError(
                "Sizda parol yo'q. Parolni /auth/reset-password orqali o'rnating",
                code="PASSWORD_NOT_SET",
            )
        if not security.verify_password(current, user.password_hash):
            raise NotAuthenticated("Joriy parol noto'g'ri", code="INVALID_CREDENTIALS")
        if current == new:
            raise AppError("Yangi parol eskisidan farq qilishi kerak", code="PASSWORD_SAME")

        user.password_hash = security.hash_password(new)
        # Boshqa qurilmalardagi sessiyalar yopiladi, joriy qurilma esa qoladi.
        await self.db.execute(
            update(AuthSession)
            .where(
                AuthSession.user_id == user.id,
                AuthSession.id != keep_session_id,
                AuthSession.revoked_at.is_(None),
            )
            .values(revoked_at=datetime.now(UTC))
        )
        record(self.db, actor_id=user.id, action="user.change_password", entity_type="user", entity_id=user.id)
        await self.db.commit()

    async def become_host(self, user: User) -> User:
        """TZ 2.3: alohida akkaunt ochmasdan Renter + Host bo'lish.

        Hozir rol darhol beriladi. Shaxsni tasdiqlash (pasport) 6-bosqichda
        qo'shiladi: e'lonni PUBLISH qilish tasdiqlangan Host'ga ruxsat etiladi.
        """
        if user.has_role(Role.HOST):
            return user  # idempotent: takroriy so'rov xato emas, natija bir xil
        user.roles.append(UserRole(role=Role.HOST))
        record(self.db, actor_id=user.id, action="user.become_host", entity_type="user", entity_id=user.id)
        await self.db.commit()
        await self.db.refresh(user, attribute_names=["roles"])
        return user

    async def get_public(self, user_id: uuid.UUID) -> User:
        user = await self.db.get(User, user_id)
        # Bloklangan yoki o'chirilgan profil "topilmadi" — sababini oshkor qilmaymiz.
        if user is None or not user.is_active:
            raise NotFound("Foydalanuvchi topilmadi", code="USER_NOT_FOUND")
        return user
