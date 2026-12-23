"""Admin endpoint'lari (TZ 16.2, 19.10).

`dependencies=[Depends(require_roles(...))]` router darajasida: bu
fayldagi BARCHA endpoint'lar avtomatik himoyalanadi. Yangi endpoint
qo'shib, himoyani unutib qo'yish imkonsiz.
"""

import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request

from app.core.pagination import Page, Pagination
from app.modules.admin.operations import AdminOperations
from app.modules.admin.schemas import (
    AdminUserOut,
    AuditLogOut,
    ChangeStatusIn,
    DashboardOut,
    GrantRoleIn,
    MessageReportOut,
    PaymentAdminOut,
    PaymentDetailOut,
    PaymentEventOut,
    RefundIn,
    ResolveReportIn,
)
from app.modules.admin.service import AdminService
from app.modules.bookings.models import BookingStatus
from app.modules.bookings.schemas import BookingOut
from app.modules.messaging.models import Message
from app.modules.payments.models import PaymentStatus, Provider
from app.modules.payments.refunds import mark_refunded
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


# ================================================================ operatsiyalar (TZ 16.1, 16.4, 19.10)

def get_operations(db: DbSession) -> AdminOperations:
    return AdminOperations(db)


Ops = Annotated[AdminOperations, Depends(get_operations)]


class AdminBookingOut(BookingOut):
    payments: list[PaymentAdminOut]
    dispute_id: uuid.UUID | None


@router.get("/dashboard", response_model=DashboardOut)
async def dashboard(ops: Ops, date_from: date | None = None, date_to: date | None = None):
    return await ops.dashboard(date_from, date_to)


@router.get("/bookings", response_model=Page[BookingOut])
async def list_bookings(
    ops: Ops, page: Pagination, status: BookingStatus | None = None,
    user_id: Annotated[uuid.UUID | None, Query(description="Renter yoki host sifatida")] = None,
    listing_id: uuid.UUID | None = None, date_from: date | None = None, date_to: date | None = None,
):
    items, total = await ops.bookings(page, status, user_id, listing_id, date_from, date_to)
    # Admin komissiyani ham ko'radi — host nuqtai nazaridan chiqaramiz.
    return Page(items=[BookingOut.from_booking(b, b.host_id) for b in items], total=total,
                limit=page.limit, offset=page.offset)


@router.get("/bookings/{booking_id}", response_model=AdminBookingOut)
async def get_booking(booking_id: uuid.UUID, ops: Ops):
    booking, payments, dispute_id = await ops.booking(booking_id)
    return AdminBookingOut(**BookingOut.from_booking(booking, booking.host_id).model_dump(),
                           payments=[PaymentAdminOut.model_validate(p) for p in payments], dispute_id=dispute_id)


@router.post("/bookings/{booking_id}/mark-refunded", response_model=BookingOut)
async def mark_booking_refunded(booking_id: uuid.UUID, data: RefundIn, actor: CurrentUser, db: DbSession,
                                request: Request):
    """Nizo qarori bo'yicha pul renter'ga QO'LDA qaytarilgandan keyin: REFUND_PENDING → REFUNDED."""
    booking = await mark_refunded(db, actor, booking_id, data.reference, _ip(request))
    return BookingOut.from_booking(booking, booking.host_id)


@router.get("/payments", response_model=Page[PaymentAdminOut])
async def list_payments(ops: Ops, page: Pagination, status: PaymentStatus | None = None,
                        provider: Provider | None = None, booking_id: uuid.UUID | None = None):
    items, total = await ops.payments(page, status, provider, booking_id)
    return Page(items=[PaymentAdminOut.model_validate(p) for p in items], total=total,
                limit=page.limit, offset=page.offset)


@router.get("/payments/{payment_id}", response_model=PaymentDetailOut)
async def get_payment(payment_id: uuid.UUID, ops: Ops):
    payment, events = await ops.payment(payment_id)
    return PaymentDetailOut(payment=PaymentAdminOut.model_validate(payment),
                            events=[PaymentEventOut.model_validate(e) for e in events])


@router.get("/message-reports", response_model=Page[MessageReportOut])
async def list_message_reports(ops: Ops, page: Pagination, resolved: bool | None = None,
                               sender_id: uuid.UUID | None = None):
    """Chat shikoyatlari navbati (eng eskisi birinchi). Faqat shikoyat qilingan xabar ko'rinadi.

    `?sender_id=` — shu foydalanuvchi yozgan xabarlarga tushgan shikoyatlar (profildagi tarix).
    """
    rows, total = await ops.message_reports(page, resolved, sender_id)
    return Page(items=[_report_out(r, m) for r, m in rows], total=total, limit=page.limit, offset=page.offset)


@router.post("/message-reports/{report_id}/resolve", response_model=MessageReportOut)
async def resolve_message_report(report_id: uuid.UUID, data: ResolveReportIn, actor: CurrentUser, ops: Ops,
                                 db: DbSession, request: Request):
    report = await ops.resolve_report(actor, report_id, data.note, _ip(request))
    return _report_out(report, await db.get(Message, report.message_id))


def _report_out(report, message) -> MessageReportOut:
    return MessageReportOut(
        id=report.id, reason=report.reason, reporter_id=report.reporter_id, message_id=message.id,
        conversation_id=message.conversation_id, sender_id=message.sender_id, message_body=message.body,
        resolved_at=report.resolved_at, resolution_note=report.resolution_note, created_at=report.created_at,
    )
