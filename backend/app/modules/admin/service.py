"""Admin amallari: foydalanuvchilarni boshqarish va rollar.

Ierarxiya qoidalari (TZ 2.4, 2.5):
  - Admin oddiy foydalanuvchilarni (Renter/Host) bloklay oladi.
  - Admin boshqa admin yoki super adminga tegolmaydi — buni faqat super admin qiladi.
  - Super adminni API orqali hech kim bloklay olmaydi va undan rol ololmaydi.
  - Hech kim o'zining statusi yoki rollarini o'zgartira olmaydi
    (tasodifan o'zini bloklab, tizimni adminsiz qoldirmaslik uchun).
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy import Select, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import AppError, Forbidden, NotFound
from app.core.pagination import PageParams
from app.modules.audit.models import AuditLog
from app.modules.audit.service import record
from app.modules.auth.models import AuthSession
from app.modules.users.models import Role, User, UserRole, UserStatus

STAFF_ROLES = (Role.ADMIN, Role.SUPER_ADMIN)


def _escape_like(value: str) -> str:
    """Qidiruv matnidagi % va _ ni oddiy belgi qilish (aks holda "%" hamma narsani topadi)."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


async def _paginate(db: AsyncSession, query: Select, page: PageParams) -> tuple[list, int]:
    total = await db.scalar(select(func.count()).select_from(query.order_by(None).subquery()))
    items = (await db.scalars(query.limit(page.limit).offset(page.offset))).all()
    return list(items), total or 0


class AdminService:
    def __init__(self, session: AsyncSession):
        self.db = session

    # ------------------------------------------------------------ o'qish

    async def list_users(
        self,
        page: PageParams,
        q: str | None = None,
        status: UserStatus | None = None,
        role: Role | None = None,
    ) -> tuple[list[User], int]:
        query = select(User).order_by(User.created_at.desc(), User.id)
        if q:
            pattern = f"%{_escape_like(q.strip())}%"
            query = query.where(
                or_(
                    User.phone.ilike(pattern, escape="\\"),
                    User.first_name.ilike(pattern, escape="\\"),
                    User.last_name.ilike(pattern, escape="\\"),
                )
            )
        if status:
            query = query.where(User.status == status)
        if role:
            # EXISTS: foydalanuvchining shu roli bormi (JOIN qatorlarni ko'paytirib yuborardi).
            query = query.where(
                select(UserRole).where(UserRole.user_id == User.id, UserRole.role == role).exists()
            )
        return await _paginate(self.db, query, page)

    async def get_user(self, user_id: uuid.UUID) -> User:
        user = await self.db.get(User, user_id)
        if user is None:
            raise NotFound("Foydalanuvchi topilmadi", code="USER_NOT_FOUND")
        return user

    async def list_audit_logs(
        self,
        page: PageParams,
        entity_type: str | None = None,
        entity_id: uuid.UUID | None = None,
        actor_id: uuid.UUID | None = None,
    ) -> tuple[list[AuditLog], int]:
        query = select(AuditLog).order_by(AuditLog.created_at.desc(), AuditLog.id)
        if entity_type:
            query = query.where(AuditLog.entity_type == entity_type)
        if entity_id:
            query = query.where(AuditLog.entity_id == entity_id)
        if actor_id:
            query = query.where(AuditLog.actor_id == actor_id)
        return await _paginate(self.db, query, page)

    # ------------------------------------------------------------ o'zgartirish

    async def change_status(
        self,
        actor: User,
        user_id: uuid.UUID,
        status: UserStatus,
        reason: str | None,
        blocked_until: datetime | None,
        ip: str | None,
    ) -> User:
        target = await self.get_user(user_id)
        self._check_can_manage(actor, target)

        before = {"status": target.status, "reason": target.status_reason,
                  "blocked_until": target.blocked_until.isoformat() if target.blocked_until else None}

        target.status = status
        if status == UserStatus.BLOCKED:
            target.status_reason = reason.strip() if reason else None
            target.blocked_until = blocked_until
            # Bloklangan odamning barcha qurilmalari darhol chiqariladi.
            await self.db.execute(
                update(AuthSession)
                .where(AuthSession.user_id == target.id, AuthSession.revoked_at.is_(None))
                .values(revoked_at=datetime.now(UTC))
            )
        else:
            target.status_reason = None
            target.blocked_until = None

        record(
            self.db,
            actor_id=actor.id,
            action="user.block" if status == UserStatus.BLOCKED else "user.unblock",
            entity_type="user",
            entity_id=target.id,
            data={"before": before, "reason": reason,
                  "blocked_until": blocked_until.isoformat() if blocked_until else None},
            ip_address=ip,
        )
        await self.db.commit()
        await self.db.refresh(target)
        return target

    async def grant_role(self, actor: User, user_id: uuid.UUID, role: Role, ip: str | None) -> User:
        target = await self.get_user(user_id)
        if target.id == actor.id:
            raise Forbidden("O'z rollaringizni o'zgartira olmaysiz", code="SELF_ACTION_FORBIDDEN")
        if not target.is_active:
            raise AppError("Faol bo'lmagan foydalanuvchiga rol berib bo'lmaydi", code="USER_INACTIVE")
        if not target.has_role(role):
            target.roles.append(UserRole(role=role))
            record(self.db, actor_id=actor.id, action="role.grant", entity_type="user",
                   entity_id=target.id, data={"role": role}, ip_address=ip)
            await self.db.commit()
            await self.db.refresh(target, attribute_names=["roles"])
        return target

    async def revoke_role(self, actor: User, user_id: uuid.UUID, role: Role, ip: str | None) -> User:
        if role != Role.ADMIN:
            raise AppError("API orqali faqat ADMIN rolini olib tashlash mumkin", code="ROLE_NOT_MANAGEABLE")
        target = await self.get_user(user_id)
        if target.id == actor.id:
            raise Forbidden("O'z rollaringizni o'zgartira olmaysiz", code="SELF_ACTION_FORBIDDEN")
        link = next((r for r in target.roles if r.role == role), None)
        if link is None:
            raise NotFound("Foydalanuvchida bu rol yo'q", code="ROLE_NOT_FOUND")
        target.roles.remove(link)  # cascade="delete-orphan" qatorni o'chiradi
        record(self.db, actor_id=actor.id, action="role.revoke", entity_type="user",
               entity_id=target.id, data={"role": role}, ip_address=ip)
        await self.db.commit()
        await self.db.refresh(target, attribute_names=["roles"])
        return target

    @staticmethod
    def _check_can_manage(actor: User, target: User) -> None:
        if target.id == actor.id:
            raise Forbidden("O'z statusingizni o'zgartira olmaysiz", code="SELF_ACTION_FORBIDDEN")
        if target.has_role(Role.SUPER_ADMIN):
            raise Forbidden("Super adminni API orqali boshqarib bo'lmaydi", code="TARGET_PROTECTED")
        if target.has_role(*STAFF_ROLES) and not actor.has_role(Role.SUPER_ADMIN):
            raise Forbidden("Adminlarni faqat super admin boshqaradi", code="TARGET_PROTECTED")
