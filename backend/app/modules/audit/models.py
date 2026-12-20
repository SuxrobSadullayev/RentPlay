"""Audit log (TZ 17.2, 21.3): muhim amallarning o'zgarmas tarixi.

"Kim, qachon, nimani, qaysi obyektda, qanday o'zgartirdi?" Nizo yoki
pul bilan bog'liq muammo chiqqanda yagona ishonchli manba shu jadval.
Qatorlar faqat qo'shiladi: kod ularni hech qachon o'zgartirmaydi va o'chirmaydi.
"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, ForeignKey, Index, String, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base, UUIDPrimaryKeyMixin


class AuditLog(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "audit_logs"
    __table_args__ = (Index("ix_audit_logs_entity", "entity_type", "entity_id"),)

    # SET NULL: admin akkaunti o'chirilsa ham, uning amallari tarixi qoladi.
    actor_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    action: Mapped[str] = mapped_column(String(64))  # masalan "user.block"
    entity_type: Mapped[str] = mapped_column(String(32))  # "user", "listing", "booking"
    entity_id: Mapped[uuid.UUID | None]
    # Erkin tuzilishdagi tafsilotlar: oldingi/yangi qiymat, sabab va h.k.
    data: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    ip_address: Mapped[str | None] = mapped_column(String(45))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
