"""Topshirish, qaytarish, depozit qaydlari, avtomatik yakunlash."""

import base64
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from app.core.config import get_settings
from app.modules.bookings.service import BookingService
from tests.conftest import sql
from tests.helpers import API, error_code, image_bytes, make_user
from tests.test_bookings import ADMIN_PHONE, HOST_PHONE, RENTER2_PHONE, RENTER_PHONE, act, book, get, publish, seeded  # noqa: F401

AUTH = {"Authorization": "Basic " + base64.b64encode(b"Paycom:test-payme-key").decode()}
MEDIA = Path(get_settings().media_root)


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
    # payload() standarti: 2 joystick, HDMI va quvvat kabeli bor, zaryadlash kabeli yo'q, depozit 1 mln so'm.
    return publish(client, host, admin)


def pay(client, host, renter, b) -> None:
    act(client, host, b["id"], "approve")
    client.post(f"{API}/bookings/{b['id']}/pay", headers=renter["headers"])
    for method, params in (("CreateTransaction", {"id": f"tx-{b['id']}", "time": 1, "amount": b["total_amount"],
                                                   "account": {"booking_id": b["id"]}}),
                           ("PerformTransaction", {"id": f"tx-{b['id']}"})):
        r = client.post(f"{API}/payments/payme", json={"method": method, "params": params, "id": 1}, headers=AUTH)
        assert "result" in r.json(), r.json()


def paid_booking(client, host, renter, listing, start=1, end=3) -> dict:
    b = book(client, renter, listing, start, end).json()
    pay(client, host, renter, b)
    return b


@pytest.fixture
def booking(client, host, renter, listing):
    return paid_booking(client, host, renter, listing)


def form(controllers=2, hdmi=True, power=True, charging=False, note="Tashqi holati yaxshi", **extra) -> dict:
    return {"controllers_count": str(controllers), "has_hdmi_cable": str(hdmi).lower(),
            "has_power_cable": str(power).lower(), "has_charging_cable": str(charging).lower(),
            "condition_note": note, **extra}


def photos(n=2, data=None) -> list:
    return [("photos", (f"p{i}.jpg", data or image_bytes(color=(i * 40, 10, 10)), "image/jpeg")) for i in range(n)]


def hand_over(client, user, b, n_photos=2, **fields):
    return client.post(f"{API}/bookings/{b['id']}/handover", data=form(**fields), files=photos(n_photos),
                       headers=user["headers"])


def return_console(client, user, b, n_photos=2, **fields):
    return client.post(f"{API}/bookings/{b['id']}/return", data=form(**fields), files=photos(n_photos),
                       headers=user["headers"])


def status(b) -> tuple:
    return sql("SELECT status, deposit_status FROM bookings WHERE id = %s", b["id"])[0]


def files_count() -> int:
    return len(list(MEDIA.rglob("handovers/**/*.webp")))


# ------------------------------------------------------------- to'liq oqim

def test_full_rental_flow(client, host, renter, booking):
    r = hand_over(client, host, booking, deposit_received="true")
    assert r.status_code == 200, r.text
    assert (r.json()["status"], r.json()["deposit_status"]) == ("READY_FOR_HANDOVER", "HELD")

    r = act(client, renter, booking["id"], "start")
    assert r.json()["status"] == "ACTIVE"
    assert r.json()["handed_over_at"] is not None

    r = return_console(client, renter, booking)
    body = r.json()
    assert body["status"] == "RETURN_PENDING" and body["late_days"] == 0
    left = datetime.fromisoformat(body["expires_at"]) - datetime.now(UTC)
    assert timedelta(hours=47) < left <= timedelta(hours=48)

    r = act(client, host, booking["id"], "complete")
    assert (r.json()["status"], r.json()["deposit_status"]) == ("COMPLETED", "RELEASED")
    assert r.json()["expires_at"] is None
    assert [e["to_status"] for e in r.json()["events"]] == [
        "PENDING_HOST", "HOST_APPROVED", "AWAITING_PAYMENT", "PAID",
        "READY_FOR_HANDOVER", "ACTIVE", "RETURN_PENDING", "COMPLETED"]


def test_records_with_photos_and_differences(client, host, renter, booking):
    hand_over(client, host, booking, n_photos=3, controllers=1)  # e'londa 2 ta
    act(client, renter, booking["id"], "start")
    return_console(client, renter, booking, controllers=1, hdmi=False)  # HDMI qaytmadi

    records = client.get(f"{API}/bookings/{booking['id']}/handovers", headers=host["headers"]).json()
    handover, ret = records
    assert handover["kind"] == "HANDOVER" and handover["created_by"] == "HOST"
    assert len(handover["photos"]) == 3
    assert handover["differences"] == ["Joystick soni: kutilgan 2, amalda 1"]  # e'lon bilan
    assert handover["confirmed_at"] is not None  # renter tasdiqlagan
    assert ret["differences"] == ["HDMI kabel: kutilgan bor, amalda yo'q"]  # topshirish bilan
    assert ret["confirmed_at"] is None  # host hali qabul qilmagan
    photo = client.get(handover["photos"][0]["url"].removeprefix("http://testserver"))
    assert photo.status_code == 200 and photo.headers["content-type"] == "image/webp"


# ------------------------------------------------------------- huquqlar va holatlar

def test_roles_are_enforced(client, sms, host, renter, booking):
    r = hand_over(client, renter, booking)
    assert r.status_code == 403 and error_code(r) == "HOST_ONLY"
    hand_over(client, host, booking)
    r = act(client, host, booking["id"], "start")
    assert r.status_code == 403 and error_code(r) == "RENTER_ONLY"
    stranger = make_user(client, sms, RENTER2_PHONE)
    assert act(client, stranger, booking["id"], "start").status_code == 404
    assert client.get(f"{API}/bookings/{booking['id']}/handovers", headers=stranger["headers"]).status_code == 404


def test_cannot_hand_over_before_payment(client, host, renter, listing):
    b = book(client, renter, listing, 1, 2).json()
    act(client, host, b["id"], "approve")
    assert hand_over(client, host, b).status_code == 409


def test_cannot_hand_over_too_early(client, host, renter, listing):
    b = paid_booking(client, host, renter, listing, 5, 7)
    r = hand_over(client, host, b)
    assert r.status_code == 409 and error_code(r) == "TOO_EARLY"


def test_handover_only_once(client, host, booking):
    assert hand_over(client, host, booking).status_code == 200
    assert hand_over(client, host, booking).status_code == 409


def test_cannot_return_before_start(client, host, renter, booking):
    hand_over(client, host, booking)
    assert return_console(client, renter, booking).status_code == 409


# ------------------------------------------------------------- rasmlar

@pytest.mark.parametrize("n", [1, 9])
def test_photo_count(client, host, booking, n):
    r = hand_over(client, host, booking, n_photos=n)
    assert r.status_code == 400 and error_code(r) == "PHOTOS_REQUIRED"


def test_invalid_photo_leaves_nothing(client, host, booking):
    before = files_count()
    r = client.post(f"{API}/bookings/{booking['id']}/handover", data=form(),
                    files=photos(1) + [("photos", ("x.jpg", b"not an image", "image/jpeg"))], headers=host["headers"])
    assert error_code(r) == "INVALID_IMAGE"
    assert files_count() == before
    assert sql("SELECT count(*) FROM handover_records")[0][0] == 0
    assert status(booking)[0] == "PAID"


def test_db_failure_cleans_up_photos(client, host, booking, monkeypatch):
    before = files_count()

    async def boom(*args, **kwargs):
        raise RuntimeError("DB xatosi simulyatsiyasi")

    monkeypatch.setattr(BookingService, "transition", boom)
    with pytest.raises(RuntimeError):
        hand_over(client, host, booking, n_photos=3)
    assert files_count() == before
    assert sql("SELECT count(*) FROM handover_records")[0][0] == 0


# ------------------------------------------------------------- qaytarish, kechikish, zarar

def test_late_return_is_recorded(client, host, renter, booking):
    hand_over(client, host, booking)
    act(client, renter, booking["id"], "start")
    # Ijara 3 kun oldin tugagan bo'lsin.
    sql("UPDATE bookings SET start_date = current_date - 5, end_date = current_date - 3 WHERE id = %s",
        booking["id"])
    r = return_console(client, renter, booking)
    assert r.json()["late_days"] == 3
    assert sql("SELECT late_days FROM handover_records WHERE kind = 'RETURN'")[0][0] == 3


def test_damage_opens_dispute(client, host, renter, booking):
    hand_over(client, host, booking, deposit_received="true")
    act(client, renter, booking["id"], "start")
    return_console(client, renter, booking)
    r = act(client, host, booking["id"], "report-damage", description="Joystick tugmasi singan, ekranda chiziq")
    assert (r.json()["status"], r.json()["deposit_status"]) == ("DISPUTED", "DISPUTED")
    assert r.json()["damage_report"].startswith("Joystick")
    assert r.json()["expires_at"] is None  # nizo avtomatik yakunlanmaydi
    assert act(client, host, booking["id"], "complete").status_code == 409


def test_host_silence_auto_completes(client, host, renter, booking):
    hand_over(client, host, booking, deposit_received="true")
    act(client, renter, booking["id"], "start")
    return_console(client, renter, booking)
    sql("UPDATE bookings SET expires_at = now() - interval '1 minute' WHERE id = %s", booking["id"])
    body = get(client, renter, booking["id"]).json()
    assert body["status"] == "COMPLETED"
    assert body["deposit_status"] == "RELEASE_PENDING"  # host depozitni qaytarishi kerak
    assert body["events"][-1]["actor"] == "SYSTEM"


def test_cannot_report_damage_after_deadline(client, host, renter, booking):
    hand_over(client, host, booking)
    act(client, renter, booking["id"], "start")
    return_console(client, renter, booking)
    sql("UPDATE bookings SET expires_at = now() - interval '1 minute' WHERE id = %s", booking["id"])
    r = act(client, host, booking["id"], "report-damage", description="Kech qolgan shikoyat matni")
    assert r.status_code == 409 and error_code(r) == "BOOKING_AUTO_COMPLETED"
    assert status(booking)[0] == "COMPLETED"


# ------------------------------------------------------------- depozit

def test_deposit_not_returned(client, host, renter, booking):
    hand_over(client, host, booking, deposit_received="true")
    act(client, renter, booking["id"], "start")
    return_console(client, renter, booking)
    r = act(client, host, booking["id"], "complete", deposit_returned=False)
    assert r.json()["deposit_status"] == "RELEASE_PENDING"


def test_deposit_not_received(client, host, renter, booking):
    r = hand_over(client, host, booking)  # deposit_received yo'q
    assert r.json()["deposit_status"] == "REQUIRED"


def test_no_deposit_listing(client, sms, host, admin, renter):
    listing = publish(client, host, admin, title="Depozitsiz PS4 e'lon", deposit_amount=0)
    b = paid_booking(client, host, renter, listing)
    assert status(b)[1] == "NOT_REQUIRED"
    r = hand_over(client, host, b, deposit_received="true")
    assert r.json()["deposit_status"] == "NOT_REQUIRED"


# ------------------------------------------------------------- to'lov bilan bog'liqlik

def test_no_refund_after_handover(client, host, booking):
    hand_over(client, host, booking)
    r = client.post(f"{API}/payments/payme", headers=AUTH, json={
        "method": "CancelTransaction", "params": {"id": f"tx-{booking['id']}", "reason": 5}, "id": 1})
    assert r.json()["error"]["code"] == -31007
    assert status(booking)[0] == "READY_FOR_HANDOVER"


def test_cannot_archive_listing_during_rental(client, host, renter, listing, booking):
    hand_over(client, host, booking)
    act(client, renter, booking["id"], "start")
    r = client.delete(f"{API}/listings/{listing['id']}", headers=host["headers"])
    assert error_code(r) == "LISTING_HAS_BOOKINGS"
