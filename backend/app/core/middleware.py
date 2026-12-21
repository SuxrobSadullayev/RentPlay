"""Har bir HTTP javobga qo'llanadigan himoya qatlamlari.

Oddiy ASGI middleware (BaseHTTPMiddleware emas): WebSocket va katta javoblarga xalal bermaydi.
"""

import json

from app.core.config import get_settings

SECURITY_HEADERS = [
    # Brauzer fayl turini "taxmin qilmasin": rasm deb kelgan fayl skript sifatida ishlamasin.
    (b"x-content-type-options", b"nosniff"),
    # Saytimizni boshqa saytga <iframe> ichida joylab, foydalanuvchini aldab bosdirish (clickjacking) yo'q.
    (b"x-frame-options", b"DENY"),
    # Boshqa saytga o'tganda to'liq URL (unda token bo'lishi mumkin) yuborilmasin.
    (b"referrer-policy", b"strict-origin-when-cross-origin"),
    (b"permissions-policy", b"camera=(), microphone=(), geolocation=()"),
]
# HTTPS majburiy (faqat production: lokalda HTTPS yo'q).
HSTS = (b"strict-transport-security", b"max-age=31536000; includeSubDomains")


class SecurityMiddleware:
    def __init__(self, app):
        self.app = app
        settings = get_settings()
        self.max_bytes = settings.max_request_mb * 1024 * 1024
        self.headers = SECURITY_HEADERS + ([HSTS] if settings.app_env == "production" else [])

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)

        # Katta so'rovni o'qishdan OLDIN rad etish (Content-Length bo'yicha). Bu — ikkinchi qatlam:
        # birinchisi nginx'dagi client_max_body_size (infra/nginx.conf).
        length = dict(scope["headers"]).get(b"content-length")
        if length is not None and length.isdigit() and int(length) > self.max_bytes:
            body = json.dumps({"error": {"code": "REQUEST_TOO_LARGE",
                                         "message": "So'rov hajmi juda katta"}}).encode()
            await send({"type": "http.response.start", "status": 413,
                        "headers": [(b"content-type", b"application/json"),
                                    (b"content-length", str(len(body)).encode()), *self.headers]})
            await send({"type": "http.response.body", "body": body})
            return

        async def send_with_headers(message):
            if message["type"] == "http.response.start":
                existing = {k.lower() for k, _ in message.get("headers", [])}
                message["headers"] = list(message.get("headers", [])) + [
                    h for h in self.headers if h[0] not in existing]
            await send(message)

        await self.app(scope, receive, send_with_headers)
