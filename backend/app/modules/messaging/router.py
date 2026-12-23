"""Chat endpoint'lari (TZ 13, 19.9) va WebSocket."""

import asyncio
import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, Query, Request, UploadFile, WebSocket, WebSocketDisconnect, status

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.core.exceptions import AppError
from app.core.pagination import Page, Pagination
from app.core.storage import Storage, get_storage
from app.modules.auth.dependencies import CurrentUser, DbSession, authenticate_token, require_roles
from app.modules.auth.models import AuthSession
from app.modules.messaging.hub import hub
from app.modules.messaging.schemas import (
    ConversationOut,
    MessageIn,
    MessageOut,
    MessagesPage,
    OpenConversationIn,
    ReadIn,
    ReportIn,
)
from app.modules.messaging.service import MessagingService
from app.modules.users.models import Role, User

router = APIRouter(tags=["messaging"])
admin_router = APIRouter(prefix="/admin/conversations", tags=["admin"])

Admin = Annotated[User, Depends(require_roles(Role.ADMIN, Role.SUPER_ADMIN))]


def get_messaging_service(db: DbSession, storage: Annotated[Storage, Depends(get_storage)]) -> MessagingService:
    return MessagingService(db, storage)


Service = Annotated[MessagingService, Depends(get_messaging_service)]


@router.get("/conversations", response_model=Page[ConversationOut])
async def my_conversations(user: CurrentUser, service: Service, page: Pagination):
    """Mening suhbatlarim: oxirgi xabar bo'yicha, o'qilmaganlar soni bilan."""
    items, total = await service.list_mine(user, page.limit, page.offset)
    return Page(items=items, total=total, limit=page.limit, offset=page.offset)


@router.post("/conversations", response_model=ConversationOut)
async def open_conversation(data: OpenConversationIn, user: CurrentUser, service: Service):
    """Bron bo'yicha suhbatni ochish (bor bo'lsa — o'shani qaytaradi)."""
    return await service.open(user, data.booking_id)


@router.get("/conversations/{conversation_id}/messages", response_model=MessagesPage)
async def messages(
    conversation_id: uuid.UUID, user: CurrentUser, service: Service,
    before: Annotated[int | None, Query(description="Shu seq'dan eskiroq xabarlar")] = None,
    after: Annotated[int | None, Query(description="Shu seq'dan keyingi xabarlar (qayta ulanganda)")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
):
    if before is not None and after is not None:
        raise AppError("before va after birga ishlatilmaydi", code="INVALID_CURSOR")
    conversation, items, has_more = await service.messages(user, conversation_id, before, after, limit)
    return MessagesPage(conversation=conversation, items=items, has_more=has_more)


@router.post("/conversations/{conversation_id}/messages", response_model=MessageOut,
             status_code=status.HTTP_201_CREATED)
async def send_message(conversation_id: uuid.UUID, data: MessageIn, user: CurrentUser, service: Service):
    return await service.send(user, conversation_id, data.body)


@router.post("/conversations/{conversation_id}/images", response_model=MessageOut,
             status_code=status.HTTP_201_CREATED)
async def send_image(
    conversation_id: uuid.UUID, user: CurrentUser, service: Service, image: Annotated[UploadFile, File()],
    caption: Annotated[str | None, Form(max_length=500)] = None,
):
    raw = await image.read(get_settings().listing_image_max_mb * 1024 * 1024 + 1)
    return await service.send_image(user, conversation_id, raw, caption.strip() if caption else None)


@router.post("/conversations/{conversation_id}/read")
async def mark_read(conversation_id: uuid.UUID, user: CurrentUser, service: Service, data: ReadIn | None = None):
    seq = await service.mark_read(user, conversation_id, data.up_to_seq if data else None)
    return {"last_read_seq": seq}


@router.post("/messages/{message_id}/report", status_code=status.HTTP_204_NO_CONTENT)
async def report_message(message_id: uuid.UUID, data: ReportIn, user: CurrentUser, service: Service):
    """TZ 13 "Shikoyat qilish": haqorat, firibgarlik, spam."""
    await service.report(user, message_id, data.reason)


@admin_router.get("/{conversation_id}/messages", response_model=list[MessageOut])
async def admin_read(
    conversation_id: uuid.UUID, admin: Admin, service: Service, request: Request,
    reason: Annotated[str, Query(min_length=5, max_length=300, description="Nima uchun o'qiyapsiz (audit)")],
):
    """Admin chatni o'qiydi — faqat sabab bilan, har bir kirish audit log'ga yoziladi."""
    ip = request.client.host if request.client else None
    return await service.admin_read(admin, conversation_id, reason, ip)


# ================================================================ WebSocket

AUTH_TIMEOUT_SECONDS = 10


@router.websocket("/ws")
async def chat_socket(ws: WebSocket):
    """Real vaqt bildirishlari: {"type": "message", ...} va {"type": "read", ...}.

    Autentifikatsiya — BIRINCHI xabarda: {"type": "auth", "token": "<access token>"}
    yoki {"type": "auth", "ticket": "<POST /auth/ws-ticket chiptasi>"} (veb-sayt uchun).
    Nega URL'da (?token=...) emas: URL'lar server va proxy log'lariga yoziladi, token esa
    15 daqiqa davomida akkauntga to'liq kirish kaliti. Brauzer WebSocket'ga
    Authorization sarlavhasini qo'sha olmaydi, shuning uchun birinchi xabar usuli.
    """
    await ws.accept()
    try:
        first = await asyncio.wait_for(ws.receive_json(), timeout=AUTH_TIMEOUT_SECONDS)
        if not isinstance(first, dict) or first.get("type") != "auth":
            raise ValueError
        # Mobil ilova — access token, veb-sayt — 60 soniyalik chipta (POST /auth/ws-ticket).
        if isinstance(first.get("token"), str):
            credential, kind = first["token"], "access"
        elif isinstance(first.get("ticket"), str):
            credential, kind = first["ticket"], "ws"
        else:
            raise ValueError
        # Sessiya faqat tekshiruv uchun — ulanish davomida bazaga ulanishni band qilib turmaymiz.
        async with SessionLocal() as db:
            auth = await authenticate_token(db, credential, kind)
    except (TimeoutError, ValueError, AppError, WebSocketDisconnect):
        await _close(ws, 4401, "Avtorizatsiya talab qilinadi")
        return

    user_id = auth.user.id
    hub.connect(user_id, ws)
    receiver = asyncio.create_task(_receive_loop(ws))
    watchdog = asyncio.create_task(_session_watchdog(auth.session_id, user_id))
    try:
        await ws.send_json({"type": "ready"})
        done, _ = await asyncio.wait({receiver, watchdog}, return_when=asyncio.FIRST_COMPLETED)
        if watchdog in done:
            # Logout, bloklash, parol almashtirish, "boshqa qurilmalardan chiqish" — sessiya yopilgan.
            await _close(ws, 4401, "Sessiya tugagan")
    finally:
        for task in (receiver, watchdog):
            task.cancel()
        hub.disconnect(user_id, ws)


async def _receive_loop(ws: WebSocket) -> None:
    try:
        while True:
            data = await ws.receive_json()
            if isinstance(data, dict) and data.get("type") == "ping":
                await ws.send_json({"type": "pong"})
    except (WebSocketDisconnect, ValueError, RuntimeError):
        pass


async def _session_watchdog(session_id: uuid.UUID, user_id: uuid.UUID) -> None:
    """Sessiya hali tirikmi — davriy tekshiruv. Tirik bo'lmasa qaytadi (ulanish yopiladi).

    Sessiyalar 5 xil joyda yopiladi; har biriga "WebSocket'ni ham yop" deb yozish o'rniga
    ulanish o'zi tekshiradi — yangi yopish usuli qo'shilsa ham, u avtomatik ishlaydi.
    """
    interval = get_settings().ws_session_check_seconds
    while True:
        await asyncio.sleep(interval)
        async with SessionLocal() as db:
            session = await db.get(AuthSession, session_id)
            user = await db.get(User, user_id)
        if session is None or session.revoked_at is not None or user is None or not user.is_active:
            return


async def _close(ws: WebSocket, code: int, reason: str) -> None:
    try:
        await ws.close(code=code, reason=reason)
    except RuntimeError:  # allaqachon yopilgan
        pass
