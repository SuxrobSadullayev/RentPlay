"""Audit yozuvini qo'shish.

`record` commit qilmaydi — yozuv asosiy amal bilan BITTA tranzaksiyada
saqlanadi. Shunda "foydalanuvchi bloklandi, lekin log yozilmadi" yoki
aksincha holat bo'lishi mumkin emas.
"""

import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.audit.models import AuditLog


def record(
    db: AsyncSession,
    *,
    actor_id: uuid.UUID | None,
    action: str,
    entity_type: str,
    entity_id: uuid.UUID | None,
    data: dict[str, Any] | None = None,
    ip_address: str | None = None,
) -> None:
    db.add(
        AuditLog(
            actor_id=actor_id,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            data=data or {},
            ip_address=ip_address,
        )
    )
