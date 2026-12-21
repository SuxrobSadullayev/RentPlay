"""15-bosqich himoyasi: yopiq fayllar, WebSocket sessiyasi, sarlavhalar, so'rov hajmi."""

import time
from urllib.parse import parse_qs, urlparse

import pytest
from starlette.websockets import WebSocketDisconnect

from app.core.config import get_settings
from app.core.storage import sign
from tests.helpers import API, error_code, make_user
from tests.test_bookings import ADMIN_PHONE, HOST_PHONE, RENTER_PHONE, publish, seeded  # noqa: F401
from tests.test_handovers import hand_over, paid_booking


@pytest.fixture
def host(client, sms):
    return make_user(client, sms, HOST_PHONE, roles=("HOST",))


@pytest.fixture
def admin(client, sms):
    return make_user(client, sms, ADMIN_PHONE, roles=("ADMIN",))


@pytest.fixture
def renter(client, sms):
    return make_user(client, sms, RENTER_PHONE)


@pytest.fixture
def listing(client, host, admin):
    return publish(client, host, admin)


@pytest.fixture
def photo_url(client, host, renter, listing) -> str:
    b = paid_booking(client, host, renter, listing)
    hand_over(client, host, b)
    records = client.get(f"{API}/bookings/{b['id']}/handovers", headers=renter["headers"]).json()
    return records[0]["photos"][0]["url"].removeprefix("http://testserver")


def parts(url: str) -> tuple[str, int, str]:
    parsed = urlparse(url)
    q = parse_qs(parsed.query)
    return parsed.path, int(q["exp"][0]), q["sig"][0]


# ------------------------------------------------------------- yopiq fayllar

def test_private_photo_via_signed_link(client, photo_url):
    assert photo_url.startswith(f"{API}/files/handovers/")
    r = client.get(photo_url)
    assert r.status_code == 200 and r.headers["content-type"] == "image/webp"
    assert r.headers["cache-control"].startswith("private")


def test_private_photo_not_under_public_media(client, photo_url):
    path, _, _ = parts(photo_url)
    key = path.removeprefix(f"{API}/files/")
    assert client.get(f"/media/{key}").status_code == 404
    assert client.get(f"/media/listings/{key}").status_code == 404
    assert client.get(f"/media/listings/../{key}").status_code == 404


def test_tampered_or_missing_signature(client, photo_url):
    path, exp, sig = parts(photo_url)
    assert client.get(path).status_code == 422  # imzosiz
    r = client.get(path, params={"exp": exp, "sig": sig[:-2] + "AA"})
    assert r.status_code == 403 and error_code(r) == "LINK_INVALID"
    # Muddatni uzaytirib bo'lmaydi — imzo muddat bilan birga hisoblangan.
    assert client.get(path, params={"exp": exp + 3600, "sig": sig}).status_code == 403


def test_expired_link(client, photo_url):
    path, _, _ = parts(photo_url)
    key = path.removeprefix(f"{API}/files/")
    past = int(time.time()) - 1
    assert client.get(path, params={"exp": past, "sig": sign(key, past)}).status_code == 403


def test_signature_is_bound_to_key(client, host, renter, listing):
    b = paid_booking(client, host, renter, listing)
    hand_over(client, host, b)
    first, second = client.get(f"{API}/bookings/{b['id']}/handovers", headers=renter["headers"]).json()[0]["photos"]
    path1, exp1, sig1 = parts(first["url"].removeprefix("http://testserver"))
    path2, _, _ = parts(second["url"].removeprefix("http://testserver"))
    assert client.get(path1, params={"exp": exp1, "sig": sig1}).status_code == 200
    # Bir faylning imzosi boshqa (MAVJUD) faylni ochmaydi.
    assert client.get(path2, params={"exp": exp1, "sig": sig1}).status_code == 403


def test_path_traversal_rejected(client):
    key = "handovers/../../etc/passwd"
    exp = int(time.time()) + 60
    r = client.get(f"{API}/files/{key}", params={"exp": exp, "sig": sign(key, exp)})
    assert r.status_code in (403, 404)


def test_public_listing_images_stay_public(client, host, admin):
    listing = publish(client, host, admin, title="Rasmli ochiq e'lon")
    url = client.get(f"{API}/listings/{listing['slug']}").json()["images"][0]["url"]
    assert "/media/listings/" in url and "sig=" not in url
    assert client.get(url.removeprefix("http://testserver")).status_code == 200


def test_public_key_not_served_by_files_endpoint(client, host, admin):
    listing = publish(client, host, admin, title="Yana bir ochiq e'lon")
    url = client.get(f"{API}/listings/{listing['slug']}").json()["images"][0]["url"]
    key = url.split("/media/", 1)[1]
    exp = int(time.time()) + 60
    assert client.get(f"{API}/files/{key}", params={"exp": exp, "sig": sign(key, exp)}).status_code == 403


# ------------------------------------------------------------- WebSocket sessiyasi

@pytest.fixture
def fast_watchdog(monkeypatch):
    monkeypatch.setattr(get_settings(), "ws_session_check_seconds", 0.05)


def connect(client, user):
    ws = client.websocket_connect(f"{API}/ws")
    socket = ws.__enter__()
    socket.send_json({"type": "auth", "token": user["token"]})
    assert socket.receive_json() == {"type": "ready"}
    return ws, socket


def test_logout_closes_open_websocket(client, renter, fast_watchdog):
    ws, socket = connect(client, renter)
    try:
        client.post(f"{API}/auth/logout", headers=renter["headers"])
        with pytest.raises(WebSocketDisconnect) as exc:
            socket.receive_json()
        assert exc.value.code == 4401
    finally:
        ws.__exit__(None, None, None)


def test_block_closes_open_websocket(client, renter, admin, fast_watchdog):
    ws, socket = connect(client, renter)
    try:
        client.patch(f"{API}/admin/users/{renter['id']}/status", json={"status": "BLOCKED", "reason": "Firibgarlik"},
                     headers=admin["headers"])
        with pytest.raises(WebSocketDisconnect) as exc:
            socket.receive_json()
        assert exc.value.code == 4401
    finally:
        ws.__exit__(None, None, None)


def test_inactive_user_disconnected_even_without_revoked_session(client, renter, fast_watchdog):
    """Ikkinchi himoya qatlami: sessiya yopilmagan bo'lsa ham, faol bo'lmagan foydalanuvchi uziladi."""
    from tests.conftest import sql
    ws, socket = connect(client, renter)
    try:
        sql("UPDATE users SET status = 'BLOCKED' WHERE id = %s", renter["id"])
        with pytest.raises(WebSocketDisconnect) as exc:
            socket.receive_json()
        assert exc.value.code == 4401
    finally:
        ws.__exit__(None, None, None)


def test_live_session_stays_connected(client, renter, fast_watchdog):
    ws, socket = connect(client, renter)
    try:
        time.sleep(0.2)  # qo'riqchi bir necha marta tekshirdi
        socket.send_json({"type": "ping"})
        assert socket.receive_json() == {"type": "pong"}
    finally:
        ws.__exit__(None, None, None)


# ------------------------------------------------------------- sarlavhalar, hajm, CORS

def test_security_headers(client):
    r = client.get(f"{API}/health")
    assert r.headers["x-content-type-options"] == "nosniff"
    assert r.headers["x-frame-options"] == "DENY"
    assert "strict-transport-security" not in r.headers  # faqat production'da


def test_request_too_large(client, renter):
    limit = get_settings().max_request_mb * 1024 * 1024
    r = client.post(f"{API}/auth/logout", headers={**renter["headers"], "content-length": str(limit + 1)},
                    content=b"")
    assert r.status_code == 413 and error_code(r) == "REQUEST_TOO_LARGE"


def test_cors_only_for_frontend(client):
    allowed = client.options(f"{API}/health", headers={"Origin": "http://localhost:3000",
                                                       "Access-Control-Request-Method": "GET"})
    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:3000"
    evil = client.options(f"{API}/health", headers={"Origin": "https://evil.example",
                                                    "Access-Control-Request-Method": "GET"})
    assert "access-control-allow-origin" not in evil.headers



# ------------------------------------------------------------- production sozlamalari

PROD_OK = {
    "app_env": "production", "jwt_secret": "x" * 40, "database_url": "postgresql+asyncpg://u:p@db:5432/rentplay",
    "redis_url": "redis://redis:6379/0", "sms_provider": "eskiz", "eskiz_email": "a@b.uz", "eskiz_password": "p",
    "payme_merchant_id": "m", "payme_key": "k", "payme_checkout_url": "https://checkout.paycom.uz",
    "media_base_url": "https://rentplay.uz/media", "files_base_url": "https://rentplay.uz/api/v1/files",
    "frontend_url": "https://rentplay.uz", "cors_origins": "https://rentplay.uz",
}


def test_production_settings_complete():
    from app.core.config import Settings
    assert Settings(_env_file=None, **PROD_OK).app_env == "production"


@pytest.mark.parametrize("override,word", [
    ({"redis_url": None}, "REDIS_URL"),
    ({"sms_provider": "console"}, "SMS_PROVIDER"),
    ({"payme_key": ""}, "PAYME"),
    ({"payme_checkout_url": "https://checkout.test.paycom.uz"}, "PAYME_CHECKOUT_URL"),
    ({"files_base_url": "http://rentplay.uz/api/v1/files"}, "https"),
    ({"cors_origins": "http://localhost:3000"}, "CORS"),
])
def test_production_refuses_unsafe_settings(override, word):
    from pydantic import ValidationError

    from app.core.config import Settings
    with pytest.raises(ValidationError, match=word):
        Settings(_env_file=None, **{**PROD_OK, **override})
