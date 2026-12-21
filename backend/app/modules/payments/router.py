"""Payme Merchant API endpoint'i (TZ 19.7, 10).

Payme kabinetida "Endpoint URL" sifatida shu manzil ko'rsatiladi:
    https://<domen>/api/v1/payments/payme

Bu endpoint'ga FAQAT Payme murojaat qiladi. Foydalanuvchi tokeni yo'q — himoya Basic Auth
(Payme kaliti) orqali. Javob har doim HTTP 200, xato JSON-RPC `error` ichida (Payme talabi).
"""

import json
from typing import Annotated

from fastapi import APIRouter, Header, Request
from fastapi.responses import JSONResponse

from app.modules.auth.dependencies import DbSession
from app.modules.payments.payme import PaymeService, check_auth

router = APIRouter(prefix="/payments", tags=["payments"])


@router.post("/payme", include_in_schema=False)
async def payme_endpoint(request: Request, db: DbSession,
                         authorization: Annotated[str | None, Header()] = None) -> JSONResponse:
    body = await request.body()
    try:
        raw = json.loads(body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return JSONResponse({"id": None, "error": {"code": -32700, "message": {
            "uz": "JSON xato", "ru": "Ошибка парсинга JSON", "en": "Parse error"}}})
    ip = request.client.host if request.client else None
    response = await PaymeService(db).handle(raw, check_auth(authorization), ip)
    return JSONResponse(response)
