"""Bildirishnomalar: bron hodisalari, kimga boradi, eslatmalar, o'qilgan, WebSocket push."""

import asyncio

import pytest

from app.cli import _tick
from tests.conftest import sql
from tests.helpers import API, error_code, make_user
from tests.test_bookings import ADMIN_PHONE, HOST_PHONE, RENTER2_PHONE, RENTER_PHONE, act, book, publish, seeded  # noqa: F401
from tests.test_handovers import hand_over, pay, return_console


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


def inbox(client, user, **params):
    return client.get(f"{API}/notifications", params=params, headers=user["headers"]).json()


def types(client, user) -> list[str]:
    return [n["type"] for n in reversed(inbox(client, user, limit=100)["items"])]


def tick() -> dict:
    return asyncio.run(_tick())


# ------------------------------------------------------------- bron hodisalari

def test_whole_rental_notifies_the_right_people(client, host, renter, listing):
    b = book(client, renter, listing, 1, 2).json()
    pay(client, host, renter, b)
    hand_over(client, host, b)
    act(client, renter, b["id"], "start")
    return_console(client, renter, b)
    act(client, host, b["id"], "complete")

    # COMPLETED host'ga bormaydi — yakunlagan o'zi.
    assert types(client, host) == ["booking.PENDING_HOST", "booking.PAID", "booking.ACTIVE",
                                   "booking.RETURN_PENDING"]
    assert types(client, renter) == ["booking.HOST_APPROVED", "booking.PAID", "booking.READY_FOR_HANDOVER",
                                     "booking.COMPLETED"]
    first = inbox(client, host)["items"][-1]
    assert first["title"] == "Yangi bron so'rovi" and first["booking_id"] == b["id"]


def test_actor_is_not_notified(client, host, renter, listing):
    b = book(client, renter, listing, 1, 2).json()
    act(client, renter, b["id"], "cancel")
    assert types(client, renter) == []  # o'zi bekor qildi
    assert types(client, host)[-1] == "booking.CANCELLED"


def test_expiry_notifies_both(client, host, renter, listing):
    b = book(client, renter, listing, 1, 2).json()
    sql("UPDATE bookings SET expires_at = now() - interval '1 minute' WHERE id = %s", b["id"])
    assert tick()["bookings_closed"] == 1
    assert types(client, renter)[-1] == "booking.EXPIRED"
    assert types(client, host)[-1] == "booking.EXPIRED"


def test_failed_action_leaves_no_notification(client, host, renter, listing):
    b = book(client, renter, listing, 1, 2).json()
    before = sql("SELECT count(*) FROM notifications")[0][0]
    # To'lanmagan bronni topshirib bo'lmaydi → tranzaksiya bekor → bildirishnoma ham yo'q.
    assert hand_over(client, host, b).status_code == 409
    assert sql("SELECT count(*) FROM notifications")[0][0] == before


# ------------------------------------------------------------- eslatmalar

def test_start_reminder_is_sent_once(client, host, renter, listing):
    b = book(client, renter, listing, 1, 2).json()
    pay(client, host, renter, b)
    assert tick()["reminders"] == 2  # renter va host
    assert tick()["reminders"] == 0  # cron qayta ishladi — takror yo'q
    assert types(client, renter).count("reminder.start") == 1


def test_return_day_and_late_reminders(client, host, renter, listing):
    b = book(client, renter, listing, 1, 2).json()
    pay(client, host, renter, b)
    hand_over(client, host, b)
    act(client, renter, b["id"], "start")
    sql("UPDATE bookings SET start_date = current_date - 1, end_date = current_date WHERE id = %s", b["id"])
    tick()
    assert "reminder.return" in types(client, renter)
    sql("UPDATE bookings SET start_date = current_date - 3, end_date = current_date - 2 WHERE id = %s", b["id"])
    tick()
    tick()
    late = [n for n in inbox(client, renter)["items"] if n["type"] == "reminder.late"]
    assert len(late) == 1 and "2 kun" in late[0]["body"]
    assert "reminder.late" not in types(client, host)


# ------------------------------------------------------------- o'qish

def test_read_and_unread_count(client, sms, host, renter, listing):
    renter2 = make_user(client, sms, RENTER2_PHONE)
    book(client, renter, listing, 1, 2)
    book(client, renter2, listing, 4, 5)
    page = inbox(client, host)
    assert (page["total"], page["unread_count"]) == (2, 2)

    nid = page["items"][0]["id"]
    assert client.post(f"{API}/notifications/{nid}/read", headers=host["headers"]).status_code == 204
    assert inbox(client, host)["unread_count"] == 1
    assert len(inbox(client, host, unread_only="true")["items"]) == 1

    # Begona bildirishnomani o'qib bo'lmaydi.
    r = client.post(f"{API}/notifications/{nid}/read", headers=renter["headers"])
    assert r.status_code == 404 and error_code(r) == "NOTIFICATION_NOT_FOUND"

    assert client.post(f"{API}/notifications/read-all", headers=host["headers"]).json() == {"marked": 1}
    assert inbox(client, host)["unread_count"] == 0


# ------------------------------------------------------------- WebSocket

def test_pushed_over_websocket_after_commit(client, host, renter, listing):
    with client.websocket_connect(f"{API}/ws") as ws:
        ws.send_json({"type": "auth", "token": host["token"]})
        assert ws.receive_json() == {"type": "ready"}
        b = book(client, renter, listing, 1, 2).json()
        event = ws.receive_json()
        assert event["type"] == "notification"
        assert event["notification"]["type"] == "booking.PENDING_HOST"
        assert event["notification"]["booking_id"] == b["id"]


def test_rolled_back_notification_is_not_pushed(client, host, renter, listing):
    b = book(client, renter, listing, 1, 2).json()
    with client.websocket_connect(f"{API}/ws") as ws:
        ws.send_json({"type": "auth", "token": renter["token"]})
        ws.receive_json()
        assert hand_over(client, host, b).status_code == 409  # rollback
        ws.send_json({"type": "ping"})
        assert ws.receive_json() == {"type": "pong"}  # birinchi kelgani — pong, bildirishnoma emas


def test_rollback_discards_pending_push(renter, monkeypatch):
    """Payme handler'idagi kabi: xato → rollback → o'sha sessiyada log yozib commit.
    Bekor qilingan bildirishnoma keyingi commit'da "tirilib" yuborilmasligi kerak."""
    import uuid

    from app.core.database import SessionLocal
    from app.modules.messaging.hub import hub
    from app.modules.notifications.service import add

    sent = []

    async def fake_publish(user_ids, payload):
        sent.append(payload)

    monkeypatch.setattr(hub, "publish", fake_publish)

    async def scenario():
        async with SessionLocal() as db:
            add(db, uuid.UUID(renter["id"]), "test.rolled_back", "Sarlavha", "Matn")
            await db.flush()
            await db.rollback()
            await db.commit()
            add(db, uuid.UUID(renter["id"]), "test.committed", "Sarlavha", "Matn")
            await db.commit()
            await asyncio.sleep(0)  # create_task qilingan push'lar bajarilsin

    asyncio.run(scenario())
    assert [p["notification"]["type"] for p in sent] == ["test.committed"]
