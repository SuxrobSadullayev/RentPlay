"""Admin operatsiyalari: dashboard, bronlar, to'lovlar, qo'lda qaytarish, e'lonni yashirish, chat shikoyatlari."""

from datetime import timedelta

import pytest

from app.core.clock import today
from tests.conftest import sql
from tests.helpers import API, error_code, make_user
from tests.test_bookings import ADMIN_PHONE, HOST_PHONE, RENTER2_PHONE, RENTER_PHONE, book, publish, seeded  # noqa: F401
from tests.test_disputes import open_dispute, resolve, take
from tests.test_handovers import hand_over, paid_booking
from tests.test_bookings import act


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


def admin_get(client, admin, path, **params):
    return client.get(f"{API}/admin{path}", params=params, headers=admin["headers"])


def refund_pending(client, host, renter, admin, listing) -> dict:
    """To'langan → topshirilgan → ACTIVE → renter nizosi → admin: pul qaytarilsin."""
    b = paid_booking(client, host, renter, listing)
    hand_over(client, host, b)
    act(client, renter, b["id"], "start")
    d = open_dispute(client, renter, b, category="NOT_AS_DESCRIBED", description="Konsol umuman yoqilmadi").json()
    take(client, admin, d)
    r = resolve(client, admin, d, resolution="RENTER_FAVOR", booking_outcome="REFUND_PENDING")
    assert r.status_code == 200, r.text
    return b


def mark_refunded(client, user, b, reference="Bank o'tkazmasi #4521"):
    return client.post(f"{API}/admin/bookings/{b['id']}/mark-refunded", json={"reference": reference},
                       headers=user["headers"])


# ------------------------------------------------------------- dashboard

def test_dashboard_money_comes_from_ledger(client, sms, host, renter, admin, listing):
    b = paid_booking(client, host, renter, listing)
    renter2 = make_user(client, sms, RENTER2_PHONE)
    book(client, renter2, listing, 5, 6)  # to'lanmagan — GMV'ga kirmaydi
    d = admin_get(client, admin, "/dashboard").json()
    assert d["gmv"] == b["total_amount"]
    assert d["commission"] == sql("SELECT commission_amount FROM bookings WHERE id = %s", b["id"])[0][0]
    assert d["refunds"] == 0
    assert (d["bookings_total"], d["active_listings"], d["active_hosts"]) == (2, 1, 1)
    assert d["users_total"] == 4

    yesterday = today() - timedelta(days=1)
    old = admin_get(client, admin, "/dashboard", date_to=yesterday.isoformat()).json()
    assert (old["gmv"], old["bookings_total"]) == (0, 0)


def test_dashboard_requires_admin(client, renter):
    assert client.get(f"{API}/admin/dashboard", headers=renter["headers"]).status_code == 403


# ------------------------------------------------------------- qo'lda pul qaytarish

def test_manual_refund(client, host, renter, admin, listing):
    b = refund_pending(client, host, renter, admin, listing)
    assert admin_get(client, admin, "/dashboard").json()["bookings_refund_pending"] == 1

    assert mark_refunded(client, renter, b).status_code == 403
    r = mark_refunded(client, admin, b)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "REFUNDED"

    # Ledger: har bir hisob bo'yicha qoldiq 0 — to'lov to'liq teskari yozildi.
    balances = sql("SELECT account, sum(amount) FROM ledger_entries WHERE booking_id = %s GROUP BY account",
                   b["id"])
    assert all(total == 0 for _, total in balances) and len(balances) == 4  # REFUND_PAYABLE ham yopildi
    assert sql("SELECT status, provider_state FROM payments WHERE booking_id = %s", b["id"])[0] == ("REFUNDED", 2)

    d = admin_get(client, admin, "/dashboard").json()
    assert (d["gmv"], d["commission"], d["refunds"]) == (0, 0, b["total_amount"])
    note = client.get(f"{API}/notifications", headers=renter["headers"]).json()["items"][0]
    assert note["type"] == "booking.REFUNDED"
    assert sql("SELECT data->>'reference' FROM audit_logs WHERE action = 'booking.mark_refunded'")[0][0] \
        == "Bank o'tkazmasi #4521"

    again = mark_refunded(client, admin, b)
    assert again.status_code == 409 and error_code(again) == "NOT_REFUND_PENDING"


def test_cannot_mark_paid_booking_refunded(client, host, renter, admin, listing):
    b = paid_booking(client, host, renter, listing)
    assert error_code(mark_refunded(client, admin, b)) == "NOT_REFUND_PENDING"


# ------------------------------------------------------------- bronlar va to'lovlar

def test_bookings_list_and_detail(client, sms, host, renter, admin, listing):
    b = paid_booking(client, host, renter, listing)
    renter2 = make_user(client, sms, RENTER2_PHONE)
    book(client, renter2, listing, 5, 6)

    all_ = admin_get(client, admin, "/bookings").json()
    assert all_["total"] == 2
    mine = admin_get(client, admin, "/bookings", user_id=renter["id"]).json()
    assert [x["id"] for x in mine["items"]] == [b["id"]]
    assert admin_get(client, admin, "/bookings", user_id=host["id"]).json()["total"] == 2
    assert admin_get(client, admin, "/bookings", status="PENDING_HOST").json()["total"] == 1

    detail = admin_get(client, admin, f"/bookings/{b['id']}").json()
    assert detail["commission_amount"] > 0
    assert [p["status"] for p in detail["payments"]] == ["SUCCESS"]
    assert detail["dispute_id"] is None


def test_payment_detail_shows_provider_exchange(client, host, renter, admin, listing):
    b = paid_booking(client, host, renter, listing)
    payments = admin_get(client, admin, "/payments", status="SUCCESS").json()
    assert payments["total"] == 1 and payments["items"][0]["booking_id"] == b["id"]
    detail = admin_get(client, admin, f"/payments/{payments['items'][0]['id']}").json()
    assert [e["method"] for e in detail["events"]] == ["CreateTransaction", "PerformTransaction"]


# ------------------------------------------------------------- e'lonni yashirish

def test_hide_listing(client, host, renter, admin, listing):
    url = f"{API}/admin/listings/{listing['id']}"
    r = client.post(f"{url}/hide", json={"reason": "Ko'p shikoyat: konsol boshqa"}, headers=admin["headers"])
    assert r.json()["status"] == "HIDDEN"

    assert client.get(f"{API}/listings").json()["total"] == 0
    assert client.get(f"{API}/listings/{listing['slug']}").status_code == 404
    assert book(client, renter, listing, 1, 2).status_code == 404
    own = client.get(f"{API}/host/listings/{listing['id']}", headers=host["headers"]).json()
    assert own["rejection_reason"] == "Ko'p shikoyat: konsol boshqa"
    assert client.post(f"{API}/listings/{listing['id']}/resume", headers=host["headers"]).status_code == 409
    assert client.patch(f"{API}/listings/{listing['id']}", json={"daily_price": 1_000_000},
                        headers=host["headers"]).status_code == 409

    client.post(f"{url}/unhide", headers=admin["headers"])
    assert client.get(f"{API}/listings").json()["total"] == 1
    actions = [a for (a,) in sql("SELECT action FROM audit_logs WHERE entity_type = 'listing' "
                                 "AND action LIKE 'listing.%%hide' ORDER BY created_at")]
    assert actions == ["listing.hide", "listing.unhide"]


def test_hide_keeps_existing_bookings(client, host, renter, admin, listing):
    b = paid_booking(client, host, renter, listing)
    client.post(f"{API}/admin/listings/{listing['id']}/hide", json={"reason": "Tekshiruv"}, headers=admin["headers"])
    assert hand_over(client, host, b).status_code == 200  # to'langan bron davom etadi


@pytest.mark.parametrize("status", ["DRAFT", "PENDING_MODERATION", "REJECTED", "ARCHIVED"])
def test_hide_only_live_listings(client, admin, listing, status):
    sql("UPDATE listings SET status = %s WHERE id = %s", status, listing["id"])
    r = client.post(f"{API}/admin/listings/{listing['id']}/hide", json={"reason": "Sabab"}, headers=admin["headers"])
    assert r.status_code == 409


# ------------------------------------------------------------- chat shikoyatlari

def test_message_report_queue(client, host, renter, admin, listing):
    b = book(client, renter, listing, 1, 2).json()
    conv = client.post(f"{API}/conversations", json={"booking_id": b["id"]}, headers=renter["headers"]).json()
    msg = client.post(f"{API}/conversations/{conv['id']}/messages", json={"body": "Haqoratli gap"},
                      headers=renter["headers"]).json()
    client.post(f"{API}/conversations/{conv['id']}/messages", json={"body": "Boshqa maxfiy gap"},
                headers=renter["headers"])
    client.post(f"{API}/messages/{msg['id']}/report", json={"reason": "Haqorat"}, headers=host["headers"])

    queue = admin_get(client, admin, "/message-reports", resolved="false").json()
    assert queue["total"] == 1
    item = queue["items"][0]
    assert item["message_body"] == "Haqoratli gap" and item["sender_id"] == renter["id"]
    assert "Boshqa maxfiy gap" not in str(queue)  # butun chat emas, faqat shikoyat qilingan xabar

    url = f"{API}/admin/message-reports/{item['id']}/resolve"
    r = client.post(url, json={"note": "Ogohlantirish berildi"}, headers=admin["headers"])
    assert r.json()["resolution_note"] == "Ogohlantirish berildi"
    assert error_code(client.post(url, json={"note": "Yana"}, headers=admin["headers"])) == "REPORT_ALREADY_RESOLVED"
    assert admin_get(client, admin, "/message-reports", resolved="false").json()["total"] == 0
    assert admin_get(client, admin, "/dashboard").json()["open_message_reports"] == 0
    assert sql("SELECT count(*) FROM audit_logs WHERE action = 'message_report.resolve'")[0][0] == 1


def test_message_reports_filter_by_sender(client, sms, host, renter, admin, listing):
    """Profildagi "shikoyatlar tarixi" (TZ 16.2): faqat shu foydalanuvchi yozgan xabarlarga tushganlari."""
    b = book(client, renter, listing, 1, 2).json()
    conv = client.post(f"{API}/conversations", json={"booking_id": b["id"]}, headers=renter["headers"]).json()
    send = lambda user, body: client.post(f"{API}/conversations/{conv['id']}/messages", json={"body": body},
                                          headers=user["headers"]).json()
    renter_msg, host_msg = send(renter, "Ijarachi xabari"), send(host, "Host xabari")
    client.post(f"{API}/messages/{renter_msg['id']}/report", json={"reason": "Haqorat"}, headers=host["headers"])
    client.post(f"{API}/messages/{host_msg['id']}/report", json={"reason": "Spam"}, headers=renter["headers"])

    about_renter = admin_get(client, admin, "/message-reports", sender_id=renter["id"]).json()
    assert about_renter["total"] == 1 and about_renter["items"][0]["message_body"] == "Ijarachi xabari"
    about_host = admin_get(client, admin, "/message-reports", sender_id=host["id"]).json()
    assert [i["reason"] for i in about_host["items"]] == ["Spam"]
    assert admin_get(client, admin, "/message-reports").json()["total"] == 2
