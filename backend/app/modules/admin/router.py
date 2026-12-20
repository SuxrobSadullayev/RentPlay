"""Admin endpoint'lari (TZ 16.2, 19.10).

`dependencies=[Depends(require_roles(...))]` router darajasida: bu
fayldagi BARCHA endpoint'lar avtomatik himoyalanadi. Yangi endpoint
qo'shib, himoyani unutib qo'yish imkonsiz.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from app.core.pagination import Page, Pagination
from app.modules.admin.schemas import AdminUserOut, AuditLogOut, ChangeStatusIn, GrantRoleIn
from app.modules.admin.service import AdminService
from app.modules.auth.dependencies import CurrentUser, DbSession, require_roles
from app.modules.users.models import Role, UserStatus

router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(require_roles(Role.ADMIN, Role.SUPER_ADMIN))],
)
SuperAdminOnly = [Depends(require_roles(Role.SUPER_ADMIN))]


def get_admin_service(db: DbSession) -> AdminService:
    return AdminService(db)


Service = Annotated[AdminService, Depends(get_admin_service)]


def _ip(request: Request) -> str | None:
    return request.client.host if request.client else None


@router.get("/users", response_model=Page[AdminUserOut])
async def list_users(
    service: Service,
    page: Pagination,
    q: Annotated[str | None, Query(max_length=100, description="Telefon, ism yoki familiya")] = None,
    status: UserStatus | None = None,
    role: Role | None = None,
) -> Page[AdminUserOut]:
    users, total = await service.list_users(page, q=q, status=status, role=role)
    return Page(items=[AdminUserOut.from_user(u) for u in users], total=total,
                limit=page.limit, offset=page.offset)


@router.get("/users/{user_id}", response_model=AdminUserOut)
async def get_user(user_id: uuid.UUID, service: Service) -> AdminUserOut:
    return AdminUserOut.from_user(await service.get_user(user_id))


@router.patch("/users/{user_id}/status", response_model=AdminUserOut)
async def change_status(
    user_id: uuid.UUID, data: ChangeStatusIn, actor: CurrentUser, service: Service, request: Request
) -> AdminUserOut:
    """Bloklash (sabab majburiy, muddat ixtiyoriy) yoki blokdan chiqarish."""
    user = await service.change_status(
        actor, user_id, data.status, data.reason, data.blocked_until, _ip(request)
    )
    return AdminUserOut.from_user(user)


@router.post("/users/{user_id}/roles", response_model=AdminUserOut, dependencies=SuperAdminOnly)
async def grant_role(
    user_id: uuid.UUID, data: GrantRoleIn, actor: CurrentUser, service: Service, request: Request
) -> AdminUserOut:
    """Admin tayinlash (faqat super admin)."""
    return AdminUserOut.from_user(await service.grant_role(actor, user_id, data.role, _ip(request)))


@router.delete("/users/{user_id}/roles/{role}", response_model=AdminUserOut, dependencies=SuperAdminOnly)
async def revoke_role(
    user_id: uuid.UUID, role: Role, actor: CurrentUser, service: Service, request: Request
) -> AdminUserOut:
    """Admin huquqini olib tashlash (faqat super admin)."""
    return AdminUserOut.from_user(await service.revoke_role(actor, user_id, role, _ip(request)))


@router.get("/audit-logs", response_model=Page[AuditLogOut], dependencies=SuperAdminOnly)
async def list_audit_logs(
    service: Service,
    page: Pagination,
    entity_type: str | None = None,
    entity_id: uuid.UUID | None = None,
    actor_id: uuid.UUID | None = None,
) -> Page[AuditLogOut]:
    """Audit log (TZ 2.5: faqat super admin ko'radi)."""
    logs, total = await service.list_audit_logs(page, entity_type, entity_id, actor_id)
    return Page(items=[AuditLogOut.model_validate(log) for log in logs], total=total,
                limit=page.limit, offset=page.offset)
