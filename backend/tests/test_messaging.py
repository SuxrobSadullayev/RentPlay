"""Chat: suhbatlar, xabarlar, kontaktlarni yashirish, o'qilgan holati, spam, shikoyat, admin audit, WebSocket."""

from pathlib import Path

import pytest
from starlette.websockets import WebSocketDisconnect

from app.core.config import get_settings
from app.modules.messaging.masking import mask_contacts
from tests.conftest import sql
from tests.helpers import API, error_code, image_bytes, make_user
from tests.test_bookings import ADMIN_PHONE, HOST_PHONE, RENTER2_PHONE, RENTER_PHONE, act, book, publish, seeded  # noqa: F401
from tests.test_handovers import pay

MEDIA = Path(get_settings().media_root)
PHONE_TEXT = "Menga qo'ng'iroq qiling: +998 90 123-45-67"


@pytest.fixture
def host(client, sms):
    return make_user(client, sms, HOST_PHONE, roles=("HOST",), first_name="Hasan")


@pytest.fixture
def admin(client, sms):
    return make_user(client, sms, ADMIN_PHONE, roles=("ADMIN",))


@pytest.fixture
def renter(client, sms):
    return make_user(client, sms, RENTER_PHONE, first_name="Rustam")


@pytest.fixture
def listing(client, host, admin):
    return publish(client, host, admin)


@pytest.fixture
def booking(client, renter, listing):
    return book(client, renter, listing, 1, 3).json()


@pytest.fixture
def conv(client, renter, booking):
    return open_conv(client, renter, booking).json()


def open_conv(client, user, booking):
    return client.post(f"{API}/conversations", json={"booking_id": booking["id"]}, headers=user["headers"])


def send(client, user, conv, body):
    return client.post(f"{API}/conversations/{conv['id']}/messages", json={"body": body}, headers=user["headers"])


def messages(client, user, conv, **params):
    return client.get(f"{API}/conversations/{conv['id']}/messages", params=params, headers=user["headers"])


def send_image(client, user, conv, caption=None, data=None):
    form = {"caption": caption} if caption else {}
    return client.post(f"{API}/conversations/{conv['id']}/images", data=form,
                       files={"image": ("a.jpg", data or image_bytes(), "image/jpeg")}, headers=user["headers"])


def conversations(client, user):
    return client.get(f"{API}/conversations", headers=user["headers"]).json()


# ------------------------------------------------------------- suhbat ochish va huquqlar

def test_open_is_idempotent_for_both_parties(client, host, renter, booking):
    first = open_conv(client, renter, booking).json()
    second = open_conv(client, host, booking).json()
    assert first["id"] == second["id"]
    assert sql("SELECT count(*) FROM conversations")[0][0] == 1
    assert first["other_party"]["first_name"] == "Hasan"
    assert second["other_party"]["first_name"] == "Rustam"
    assert first["listing_title"] and first["can_write"] is True


def test_strangers_cannot_see_or_write(client, sms, booking, conv):
    stranger = make_user(client, sms, RENTER2_PHONE)
    assert open_conv(client, stranger, booking).status_code == 404
    assert messages(client, stranger, conv).status_code == 404
    r = send(client, stranger, conv, "salom")
    assert r.status_code == 404 and error_code(r) == "CONVERSATION_NOT_FOUND"
    assert conversations(client, stranger)["total"] == 0


def test_exchange_and_history_order(client, host, renter, conv):
    for i in range(5):
        assert send(client, renter if i % 2 == 0 else host, conv, f"xabar {i}").status_code == 201
    page = messages(client, host, conv).json()
    assert [m["body"] for m in page["items"]] == [f"xabar {i}" for i in range(5)]
    assert page["has_more"] is False

    older = messages(client, host, conv, limit=2).json()
    assert [m["body"] for m in older["items"]] == ["xabar 3", "xabar 4"] and older["has_more"]
    before = older["items"][0]["seq"]
    rest = messages(client, host, conv, before=before, limit=10).json()
    assert [m["body"] for m in rest["items"]] == ["xabar 0", "xabar 1", "xabar 2"]

    after = messages(client, host, conv, after=page["items"][2]["seq"]).json()
    assert [m["body"] for m in after["items"]] == ["xabar 3", "xabar 4"]


def test_empty_message_rejected(client, renter, conv):
    assert send(client, renter, conv, "   ").status_code == 422


# ------------------------------------------------------------- kontaktlarni yashirish

@pytest.mark.parametrize("text", [
    "+998 90 123-45-67", "901234567", "8600 1234 5678 9012", "@rentplay_host", "t.me/hasan", "hasan@mail.uz",
])
def test_contacts_are_detected(text):
    masked, changed = mask_contacts(f"Yozing: {text} rahmat")
    assert changed and text not in masked


@pytest.mark.parametrize("text", ["Narxi 150 000 so'm", "Soat 18:30 da", "PS5 825 GB, 2 ta joystick", "3-5 yanvar"])
def test_normal_text_is_not_masked(text):
    assert mask_contacts(text) == (text, False)


def test_contacts_hidden_before_payment(client, renter, conv):
    r = send(client, renter, conv, PHONE_TEXT).json()
    assert r["was_masked"] is True and "123-45-67" not in r["body"]
    # Asl matn bazada ham yo'q.
    assert sql("SELECT count(*) FROM messages WHERE body LIKE '%%45-67%%'")[0][0] == 0


def test_contacts_allowed_after_payment(client, host, renter, booking, conv):
    pay(client, host, renter, booking)
    r = send(client, renter, conv, PHONE_TEXT).json()
    assert r["was_masked"] is False and r["body"] == PHONE_TEXT


# ------------------------------------------------------------- o'qilgan holati

def test_unread_and_read_receipts(client, host, renter, conv):
    for i in range(3):
        send(client, renter, conv, f"savol {i}")
    host_view = conversations(client, host)["items"][0]
    assert host_view["unread_count"] == 3
    assert host_view["last_message"]["body"] == "savol 2"
    assert conversations(client, renter)["items"][0]["unread_count"] == 0  # o'z xabarlari

    last = host_view["last_message"]["seq"]
    r = client.post(f"{API}/conversations/{conv['id']}/read", json={"up_to_seq": last - 1}, headers=host["headers"])
    assert r.json()["last_read_seq"] == last - 1
    assert conversations(client, host)["items"][0]["unread_count"] == 1

    client.post(f"{API}/conversations/{conv['id']}/read", headers=host["headers"])
    assert conversations(client, host)["items"][0]["unread_count"] == 0
    # Renter ✓✓ ni ko'radi.
    assert conversations(client, renter)["items"][0]["other_last_read_seq"] == last

    # Orqaga qaytmaydi (eski qurilmadan kelgan "1 gacha o'qidim").
    r = client.post(f"{API}/conversations/{conv['id']}/read", json={"up_to_seq": 1}, headers=host["headers"])
    assert r.json()["last_read_seq"] == last


def test_list_sorted_by_last_message(client, sms, host, renter, listing, conv):
    renter2 = make_user(client, sms, RENTER2_PHONE)
    b2 = book(client, renter2, listing, 5, 6).json()
    conv2 = open_conv(client, renter2, b2).json()
    send(client, renter, conv, "birinchi")
    send(client, renter2, conv2, "ikkinchi")
    items = conversations(client, host)["items"]
    assert [c["id"] for c in items] == [conv2["id"], conv["id"]]
    send(client, renter, conv, "yana")
    assert conversations(client, host)["items"][0]["id"] == conv["id"]


# ------------------------------------------------------------- yopilgan bron

def test_chat_read_only_after_rejection(client, host, renter, booking, conv):
    send(client, renter, conv, "salom")
    act(client, host, booking["id"], "reject", reason="Band bo'lib qoldi")
    r = send(client, renter, conv, "nega?")
    assert r.status_code == 409 and error_code(r) == "CHAT_CLOSED"
    assert len(messages(client, renter, conv).json()["items"]) == 1  # o'qish mumkin
    assert conversations(client, renter)["items"][0]["can_write"] is False


def test_chat_closes_14_days_after_completion(client, host, renter, booking, conv):
    sql("UPDATE bookings SET status = 'COMPLETED', completed_at = now() - interval '13 days' WHERE id = %s",
        booking["id"])
    assert send(client, renter, conv, "rahmat!").status_code == 201
    sql("UPDATE bookings SET completed_at = now() - interval '15 days' WHERE id = %s", booking["id"])
    assert error_code(send(client, renter, conv, "yana bir narsa")) == "CHAT_CLOSED"


def test_expired_booking_closes_chat(client, renter, booking, conv):
    sql("UPDATE bookings SET expires_at = now() - interval '1 minute' WHERE id = %s", booking["id"])
    assert error_code(send(client, renter, conv, "salom")) == "CHAT_CLOSED"


# ------------------------------------------------------------- spam cheklovi

def test_message_rate_limit(client, renter, conv, monkeypatch):
    monkeypatch.setattr(get_settings(), "chat_messages_per_minute", 3)
    for i in range(3):
        assert send(client, renter, conv, f"x{i}").status_code == 201
    r = send(client, renter, conv, "x3")
    assert r.status_code == 429 and error_code(r) == "CHAT_RATE_LIMIT"
    # Bir daqiqa o'tdi.
    sql("UPDATE messages SET created_at = now() - interval '2 minutes'")
    assert send(client, renter, conv, "x4").status_code == 201


def test_rate_limit_is_per_sender(client, host, renter, conv, monkeypatch):
    monkeypatch.setattr(get_settings(), "chat_messages_per_minute", 2)
    send(client, renter, conv, "a")
    send(client, renter, conv, "b")
    assert send(client, host, conv, "javob").status_code == 201


# ------------------------------------------------------------- rasmlar

def test_send_image(client, host, renter, conv):
    r = send_image(client, renter, conv, caption="Shu o'yin bormi? @rentplay_shop")
    assert r.status_code == 201
    body = r.json()
    assert body["image"]["width"] == 800 and body["was_masked"] is True
    photo = client.get(body["image"]["url"].removeprefix("http://testserver"))
    assert photo.headers["content-type"] == "image/webp"


def test_image_daily_limit(client, renter, conv, monkeypatch):
    monkeypatch.setattr(get_settings(), "chat_images_per_day", 2)
    for _ in range(2):
        assert send_image(client, renter, conv).status_code == 201
    r = send_image(client, renter, conv)
    assert r.status_code == 429 and error_code(r) == "IMAGE_LIMIT"
    assert len(list((MEDIA / "chat" / conv["id"]).glob("*.webp"))) == 2  # rad etilgan rasm saqlanmadi


def test_invalid_image(client, renter, conv):
    assert error_code(send_image(client, renter, conv, data=b"not an image")) == "INVALID_IMAGE"


# ------------------------------------------------------------- shikoyat va admin

def test_report_message(client, host, renter, conv):
    msg = send(client, renter, conv, "haqoratli xabar").json()
    url = f"{API}/messages/{msg['id']}/report"
    assert client.post(url, json={"reason": "Haqorat"}, headers=host["headers"]).status_code == 204
    r = client.post(url, json={"reason": "Haqorat"}, headers=host["headers"])
    assert error_code(r) == "ALREADY_REPORTED"
    r = client.post(url, json={"reason": "O'zimga"}, headers=renter["headers"])
    assert error_code(r) == "REPORT_OWN_MESSAGE"


def test_stranger_cannot_report(client, sms, renter, conv):
    msg = send(client, renter, conv, "xabar").json()
    stranger = make_user(client, sms, RENTER2_PHONE)
    r = client.post(f"{API}/messages/{msg['id']}/report", json={"reason": "spam"}, headers=stranger["headers"])
    assert r.status_code == 404


def test_admin_read_is_audited(client, admin, renter, conv):
    send(client, renter, conv, "salom")
    url = f"{API}/admin/conversations/{conv['id']}/messages"
    assert client.get(url, headers=admin["headers"]).status_code == 422  # sababsiz — yo'q
    assert client.get(url, headers=renter["headers"]).status_code == 403
    r = client.get(url, params={"reason": "Shikoyat #12 tekshiruvi"}, headers=admin["headers"])
    assert [m["body"] for m in r.json()] == ["salom"]
    rows = sql("SELECT actor_id::text, data->>'reason' FROM audit_logs WHERE action = 'chat.admin_read'")
    assert rows == [(admin["id"], "Shikoyat #12 tekshiruvi")]


# ------------------------------------------------------------- WebSocket

def ws_auth(ws, token):
    ws.send_json({"type": "auth", "token": token})
    return ws.receive_json()


def test_websocket_delivers_messages_and_receipts(client, host, renter, conv):
    with client.websocket_connect(f"{API}/ws") as ws:
        assert ws_auth(ws, host["token"]) == {"type": "ready"}
        send(client, renter, conv, "real vaqtda salom")
        event = ws.receive_json()
        assert event["type"] == "message" and event["message"]["body"] == "real vaqtda salom"

        with client.websocket_connect(f"{API}/ws") as renter_ws:
            ws_auth(renter_ws, renter["token"])
            client.post(f"{API}/conversations/{conv['id']}/read", headers=host["headers"])
            receipt = renter_ws.receive_json()
            assert receipt == {"type": "read", "conversation_id": conv["id"], "seq": event["message"]["seq"]}

        ws.send_json({"type": "ping"})
        assert ws.receive_json() == {"type": "pong"}


def test_websocket_requires_auth(client, renter):
    with client.websocket_connect(f"{API}/ws") as ws:
        ws.send_json({"type": "auth", "token": "yaroqsiz"})
        with pytest.raises(WebSocketDisconnect) as exc:
            ws.receive_json()
    assert exc.value.code == 4401


def test_websocket_rejects_logged_out_session(client, renter):
    client.post(f"{API}/auth/logout", headers=renter["headers"])
    with client.websocket_connect(f"{API}/ws") as ws:
        ws.send_json({"type": "auth", "token": renter["token"]})
        with pytest.raises(WebSocketDisconnect) as exc:
            ws.receive_json()
    assert exc.value.code == 4401


def test_strangers_do_not_receive_events(client, sms, renter, conv):
    stranger = make_user(client, sms, RENTER2_PHONE)
    with client.websocket_connect(f"{API}/ws") as ws:
        ws_auth(ws, stranger["token"])
        send(client, renter, conv, "maxfiy")
        ws.send_json({"type": "ping"})
        assert ws.receive_json() == {"type": "pong"}  # birinchi kelgan narsa — xabar emas, pong


def test_websocket_accepts_ws_ticket(client, host, renter, conv):
    """Veb-sayt: token JavaScript'ga berilmaydi, uning o'rniga 60 soniyalik chipta."""
    r = client.post(f"{API}/auth/ws-ticket", headers=host["headers"])
    assert r.status_code == 200
    body = r.json()
    assert body["expires_in"] == 60
    with client.websocket_connect(f"{API}/ws") as ws:
        ws.send_json({"type": "auth", "ticket": body["ticket"]})
        assert ws.receive_json() == {"type": "ready"}
        send(client, renter, conv, "salom")
        assert ws.receive_json()["type"] == "message"


def test_ws_ticket_is_not_an_access_token(client, host):
    ticket = client.post(f"{API}/auth/ws-ticket", headers=host["headers"]).json()["ticket"]
    r = client.get(f"{API}/auth/me", headers={"Authorization": f"Bearer {ticket}"})
    assert r.status_code == 401
    # Va aksincha: access token "ticket" sifatida qabul qilinmaydi.
    with client.websocket_connect(f"{API}/ws") as ws:
        ws.send_json({"type": "auth", "ticket": host["token"]})
        with pytest.raises(WebSocketDisconnect) as exc:
            ws.receive_json()
    assert exc.value.code == 4401


def test_ws_ticket_dies_with_session(client, renter):
    ticket = client.post(f"{API}/auth/ws-ticket", headers=renter["headers"]).json()["ticket"]
    client.post(f"{API}/auth/logout", headers=renter["headers"])
    with client.websocket_connect(f"{API}/ws") as ws:
        ws.send_json({"type": "auth", "ticket": ticket})
        with pytest.raises(WebSocketDisconnect) as exc:
            ws.receive_json()
    assert exc.value.code == 4401


def test_ws_ticket_requires_login(client):
    assert client.post(f"{API}/auth/ws-ticket").status_code == 401
