"""Ilova xatolari va ularni bir xil JSON formatga aylantirish.

Service qatlami HTTP haqida bilmasligi kerak: u `AppError` chiqaradi,
bu yerdagi handler esa uni HTTP javobga aylantiradi. Frontend har doim
bir xil formatni oladi:

    {"error": {"code": "OTP_INVALID", "message": "..."}}

`code` frontend uchun (tarjima, shartli logika), `message` odam uchun.
"""

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse


class AppError(Exception):
    status_code = 400
    code = "BAD_REQUEST"

    def __init__(self, message: str, *, code: str | None = None, status_code: int | None = None):
        super().__init__(message)
        self.message = message
        if code:
            self.code = code
        if status_code:
            self.status_code = status_code


class NotAuthenticated(AppError):
    status_code = 401
    code = "NOT_AUTHENTICATED"


class Forbidden(AppError):
    status_code = 403
    code = "FORBIDDEN"


class NotFound(AppError):
    status_code = 404
    code = "NOT_FOUND"


class Conflict(AppError):
    status_code = 409
    code = "CONFLICT"


class TooManyRequests(AppError):
    status_code = 429
    code = "TOO_MANY_REQUESTS"


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def handle_app_error(_: Request, exc: AppError) -> JSONResponse:
        headers = {"WWW-Authenticate": "Bearer"} if exc.status_code == 401 else None
        return JSONResponse(
            status_code=exc.status_code,
            content={"error": {"code": exc.code, "message": exc.message}},
            headers=headers,
        )


def forbid_own_case(actor_id, *party_ids, what: str) -> None:
    """Manfaatlar to'qnashuvi: admin o'zi ishtirok etgan ish (o'z e'loni, broni, sharhi, xabari) bo'yicha qaror
    chiqarmaydi — aks holda o'z nizosida depozitni o'ziga berishi yoki o'z e'lonini o'zi tasdiqlashi mumkin edi.
    Super admin ham bundan mustasno emas: bunday ishni boshqa admin ko'rib chiqadi."""
    if actor_id in party_ids:
        raise Forbidden(f"O'zingiz ishtirok etgan {what} bo'yicha qaror chiqara olmaysiz — uni boshqa admin ko'rib chiqadi",
                        code="CONFLICT_OF_INTEREST")
