"""Host daromadi va o'tkazmalar (TZ 10.4).

- host_router  /host/...           — faqat HOST: o'z daromadi, kartasi, olgan pullari
- admin_router /admin/payouts/...  — kimga qancha o'tkazish kerak va o'tkazmani qayd qilish
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Request, status

from app.core.pagination import Page, Pagination
from app.modules.auth.dependencies import CurrentUser, DbSession, require_roles
from app.modules.payouts.schemas import (
    AdminPayoutOut,
    DueDetailOut,
    DueHostOut,
    EarningOut,
    EarningsOut,
    PayoutCardIn,
    PayoutCardOut,
    PayoutIn,
    PayoutOut,
)
from app.modules.payouts.service import PayoutService
from app.modules.users.models import Role

host_router = APIRouter(prefix="/host", tags=["host"], dependencies=[Depends(require_roles(Role.HOST))])
admin_router = APIRouter(prefix="/admin/payouts", tags=["admin"],
                         dependencies=[Depends(require_roles(Role.ADMIN, Role.SUPER_ADMIN))])


def get_service(db: DbSession) -> PayoutService:
    return PayoutService(db)


Service = Annotated[PayoutService, Depends(get_service)]


def _ip(request: Request) -> str | None:
    return request.client.host if request.client else None


@host_router.get("/earnings", response_model=EarningsOut)
async def earnings(user: CurrentUser, service: Service):
    return await service.earnings(user)


@host_router.get("/earnings/bookings", response_model=Page[EarningOut])
async def earning_items(user: CurrentUser, service: Service, page: Pagination):
    items, total = await service.earning_items(user, page)
    return Page(items=items, total=total, limit=page.limit, offset=page.offset)


@host_router.get("/payouts", response_model=Page[PayoutOut])
async def host_payouts(user: CurrentUser, service: Service, page: Pagination):
    items, total = await service.host_payouts(user, page)
    return Page(items=[PayoutOut.model_validate(p) for p in items], total=total, limit=page.limit, offset=page.offset)


@host_router.put("/payout-card", response_model=PayoutCardOut)
async def set_card(data: PayoutCardIn, user: CurrentUser, service: Service, request: Request):
    return await service.set_card(user, data, _ip(request))


@admin_router.get("/due", response_model=Page[DueHostOut])
async def due(service: Service, page: Pagination):
    items, total = await service.due(page)
    return Page(items=items, total=total, limit=page.limit, offset=page.offset)


@admin_router.get("/due/{host_id}", response_model=DueDetailOut)
async def due_detail(host_id: uuid.UUID, service: Service):
    return await service.due_detail(host_id)


@admin_router.get("", response_model=Page[AdminPayoutOut])
async def history(service: Service, page: Pagination, host_id: uuid.UUID | None = None):
    items, total = await service.history(page, host_id)
    return Page(items=items, total=total, limit=page.limit, offset=page.offset)


@admin_router.post("", response_model=AdminPayoutOut, status_code=status.HTTP_201_CREATED)
async def create(data: PayoutIn, actor: CurrentUser, service: Service, request: Request):
    return await service.with_host(await service.create(actor, data, _ip(request)))
