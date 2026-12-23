"""Manfaatlar to'qnashuvi: admin o'zi ishtirok etgan ish bo'yicha qaror chiqara olmaydi (CONFLICT_OF_INTEREST)."""

import pytest

from tests.conftest import sql
from tests.helpers import API, error_code, make_user
from tests.test_admin_ops import mark_refunded, refund_pending
from tests.test_bookings import ADMIN_PHONE, HOST_PHONE, RENTER_PHONE, book, publish, seeded  # noqa: F401
from tests.test_disputes import open_dispute, resolve, take
from tests.test_handovers import hand_over, paid_booking, return_console
from tests.test_bookings import act
from tests.test_listings import create_ready
from tests.test_reviews import both_review, completed, listing_reviews

CONFLICT = (403, "CONFLICT_OF_INTEREST")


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


def promote(user, role="ADMIN") -> None:
    """Ishtirokchini admin qiladi (rollar har so'rovda bazadan o'qiladi — token yangilash shart emas)."""
    sql("INSERT INTO user_roles (user_id, role) VALUES (%s, %s)", user["id"], role)


def status(r) -> tuple:
    return r.status_code, error_code(r)


def test_admin_cannot_moderate_own_listing(client, host, admin):
    promote(host, "SUPER_ADMIN")  # super admin ham o'z e'lonini tasdiqlamaydi
    own = create_ready(client, host)
    client.post(f"{API}/listings/{own['id']}/submit", headers=host["headers"])
    url = f"{API}/admin/listings/{own['id']}"
    assert status(client.post(f"{url}/approve", headers=host["headers"])) == CONFLICT
    assert status(client.post(f"{url}/reject", json={"reason": "O'zimniki"}, headers=host["headers"])) == CONFLICT
    assert client.post(f"{url}/approve", headers=admin["headers"]).status_code == 200
    assert status(client.post(f"{url}/hide", json={"reason": "Sinov"}, headers=host["headers"])) == CONFLICT
    assert client.post(f"{url}/hide", json={"reason": "Shikoyat bor"}, headers=admin["headers"]).status_code == 200
    assert status(client.post(f"{url}/unhide", headers=host["headers"])) == CONFLICT
    assert sql("SELECT status FROM listings WHERE id = %s", own["id"])[0][0] == "HIDDEN"


def test_admin_cannot_judge_own_dispute(client, host, renter, admin, listing):
    b = paid_booking(client, host, renter, listing)
    hand_over(client, host, b, deposit_received="true")
    act(client, renter, b["id"], "start")
    return_console(client, renter, b)
    d = open_dispute(client, host, b).json()
    promote(host)
    assert status(take(client, host, d)) == CONFLICT
    # Himoya qatlami: hatto biriktirilgan bo'lsa ham (masalan, qo'lda), ishtirokchi qaror chiqara olmaydi.
    sql("UPDATE disputes SET status = 'UNDER_REVIEW', assigned_admin_id = %s WHERE id = %s", host["id"], d["id"])
    assert status(resolve(client, host, d, deposit_decision="CLAIM", awarded_amount=100)) == CONFLICT
    assert sql("SELECT status, deposit_status FROM bookings WHERE id = %s", b["id"])[0] == ("DISPUTED", "DISPUTED")


def test_admin_cannot_mark_own_booking_refunded(client, host, renter, admin, listing):
    b = refund_pending(client, host, renter, admin, listing)
    promote(renter)
    assert status(mark_refunded(client, renter, b)) == CONFLICT
    promote(host)
    assert status(mark_refunded(client, host, b)) == CONFLICT
    assert mark_refunded(client, admin, b).status_code == 200


def test_admin_cannot_moderate_reviews_by_or_about_themselves(client, host, renter, admin, listing):
    b = completed(client, renter, listing)
    both_review(client, host, renter, b, 1)
    about_host = listing_reviews(client, listing)["items"][0]["id"]  # renter → host
    by_host = client.get(f"{API}/users/{renter['id']}/reviews", params={"role": "RENTER"}).json()["items"][0]["id"]
    promote(host)
    for rid in (about_host, by_host):
        assert status(client.post(f"{API}/admin/reviews/{rid}/hide", json={"reason": "Yoqmadi"},
                                  headers=host["headers"])) == CONFLICT
    assert client.post(f"{API}/admin/reviews/{about_host}/hide", json={"reason": "Haqorat"},
                       headers=admin["headers"]).status_code == 200
    assert status(client.post(f"{API}/admin/reviews/{about_host}/unhide", headers=host["headers"])) == CONFLICT


def test_admin_cannot_resolve_report_they_are_part_of(client, host, renter, admin, listing):
    b = book(client, renter, listing, 1, 2).json()
    conv = client.post(f"{API}/conversations", json={"booking_id": b["id"]}, headers=renter["headers"]).json()
    msg = client.post(f"{API}/conversations/{conv['id']}/messages", json={"body": "Qo'pol gap"},
                      headers=renter["headers"]).json()
    client.post(f"{API}/messages/{msg['id']}/report", json={"reason": "Haqorat"}, headers=host["headers"])
    report = client.get(f"{API}/admin/message-reports", headers=admin["headers"]).json()["items"][0]
    url = f"{API}/admin/message-reports/{report['id']}/resolve"
    promote(host)  # shikoyat qilgan
    assert status(client.post(url, json={"note": "Jazolansin"}, headers=host["headers"])) == CONFLICT
    promote(renter)  # yozgan
    assert status(client.post(url, json={"note": "Hech gap yo'q"}, headers=renter["headers"])) == CONFLICT
    assert client.post(url, json={"note": "Ogohlantirildi"}, headers=admin["headers"]).status_code == 200
