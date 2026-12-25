"""Host'larga pul o'tkazish (TZ 10.4): daromad bosqichlari, karta, qayd qilish, ledger, ruxsatlar."""

import asyncio
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta

import pytest

from app.core.clock import today
from app.core.database import SessionLocal
from app.modules.payouts.service import remind_cards
from tests.conftest import sql
from tests.helpers import API, error_code, make_user
from tests.test_bookings import act, publish, seeded  # noqa: F401
from tests.test_cancellation import (  # noqa: F401
    COMMISSION,
    DAILY,
    TOTAL,
    admin,
    balances,
    cancel,
    host,
    last_note,
    listing,
    paid,
    renter,
)

PAYOUT = TOTAL - COMMISSION
CARD = "8600123412345678"


def set_card(client, user, number=CARD, holder="Ali Valiyev"):
    return client.put(f"{API}/host/payout-card", json={"number": number, "holder": holder}, headers=user["headers"])


def earnings(client, user) -> dict:
    r = client.get(f"{API}/host/earnings", headers=user["headers"])
    assert r.status_code == 200, r.text
    return r.json()


def amounts(client, user) -> tuple:
    e = earnings(client, user)
    return e["upcoming"], e["waiting"], e["ready"], e["paid"]


def items(client, user) -> list[dict]:
    return client.get(f"{API}/host/earnings/bookings", headers=user["headers"]).json()["items"]


def due(client, user) -> list[dict]:
    r = client.get(f"{API}/admin/payouts/due", headers=user["headers"])
    assert r.status_code == 200, r.text
    return r.json()["items"]


def pay(client, admin, host, amount=PAYOUT, last4=CARD[-4:], reference="P2P 778812", paid_on=None):
    return client.post(f"{API}/admin/payouts", headers=admin["headers"], json={
        "host_id": host["id"], "expected_amount": amount, "expected_card_last4": last4, "reference": reference,
        "paid_on": (paid_on or today()).isoformat()})


def complete(b, days_ago: float) -> None:
    """Ijara `days_ago` kun oldin yakunlangan (topshirish bosqichlari test_handovers'da tekshirilgan)."""
    sql("UPDATE bookings SET status = 'COMPLETED', expires_at = NULL, completed_at = now() - make_interval(hours => %s)"
        " WHERE id = %s", int(days_ago * 24), b["id"])


@pytest.fixture
def done(paid):
    b = paid(5)
    complete(b, 3)
    return b


def test_money_moves_through_the_stages(client, host, admin, paid):
    b = paid(5)
    assert amounts(client, host) == (PAYOUT, 0, 0, 0)
    complete(b, 1.9)
    assert amounts(client, host) == (0, PAYOUT, 0, 0)
    assert due(client, admin) == []
    complete(b, 2.1)
    assert amounts(client, host) == (0, 0, PAYOUT, 0)
    set_card(client, host)
    assert pay(client, admin, host).status_code == 201
    assert amounts(client, host) == (0, 0, 0, PAYOUT)
    assert items(client, host)[0]["state"] == "PAID"


def test_payout_closes_the_debt_in_the_ledger(client, host, admin, done):
    set_card(client, host)
    row = due(client, admin)[0]
    assert (row["host_id"], row["amount"], row["bookings"], row["has_card"]) == (host["id"], PAYOUT, 1, True)
    dash = lambda: client.get(f"{API}/admin/dashboard", headers=admin["headers"]).json()  # noqa: E731
    before = dash()
    assert before["payouts_due"] == PAYOUT
    r = pay(client, admin, host)
    assert r.status_code == 201, r.text
    assert (r.json()["amount"], r.json()["card_last4"]) == (PAYOUT, "5678")
    assert balances(done) == {"PROVIDER_CLEARING": TOTAL, "PLATFORM_REVENUE": -COMMISSION, "PAYOUTS_SENT": -PAYOUT}
    after = dash()
    assert (after["gmv"], after["refunds"], after["payouts_due"]) == (before["gmv"], before["refunds"], 0)
    assert due(client, admin) == []
    assert last_note(host)[0] == "payout.sent" and "405 000 so'm" in last_note(host)[1]
    assert sql("SELECT count(*) FROM audit_logs WHERE action = 'payout.create'") == [(1,)]
    mine = client.get(f"{API}/host/payouts", headers=host["headers"]).json()["items"]
    assert [p["reference"] for p in mine] == ["P2P 778812"]


def test_same_booking_is_never_paid_twice(client, host, admin, done):
    set_card(client, host)
    with ThreadPoolExecutor(2) as pool:
        codes = sorted(r.status_code for r in pool.map(lambda _: pay(client, admin, host), range(2)))
    assert codes == [201, 409]
    assert error_code(pay(client, admin, host)) == "PAYOUT_CHANGED"
    assert sql("SELECT count(*) FROM payouts") == [(1,)]


def test_admin_must_confirm_what_was_sent(client, host, admin, done):
    assert error_code(pay(client, admin, host)) == "PAYOUT_CARD_MISSING"
    set_card(client, host)
    assert error_code(pay(client, admin, host, amount=PAYOUT + 100)) == "PAYOUT_CHANGED"
    set_card(client, host, number="9860 1111 2222 3333")
    assert error_code(pay(client, admin, host)) == "PAYOUT_CARD_CHANGED"
    assert error_code(pay(client, admin, host, last4="3333", paid_on=today() + timedelta(days=1))) \
        == "PAYOUT_DATE_INVALID"
    assert pay(client, admin, host, last4="3333").status_code == 201


def test_cancelled_booking_pays_only_the_kept_part(client, host, renter, admin, paid):
    half = paid(1)
    assert cancel(client, renter, half, TOTAL // 2).status_code == 200
    full = paid(10)
    assert cancel(client, renter, full, TOTAL).status_code == 200
    assert amounts(client, host) == (0, PAYOUT // 2, 0, 0)  # to'liq qaytgan bron umuman ko'rinmaydi
    assert len(items(client, host)) == 1
    sql("UPDATE bookings SET closed_at = closed_at - interval '3 days'")
    set_card(client, host)
    assert pay(client, admin, host, amount=PAYOUT // 2).status_code == 201


def test_disputed_booking_is_not_ready(client, host, admin, done):
    sql("UPDATE bookings SET status = 'DISPUTED' WHERE id = %s", done["id"])
    assert amounts(client, host) == (PAYOUT, 0, 0, 0)
    assert due(client, admin) == []


def test_card_number_is_shown_in_full_only_to_admins(client, host, renter, admin, done):
    r = set_card(client, host, number="8600 1234 1234 5678")
    assert r.status_code == 200 and CARD not in r.text and r.json()["last4"] == "5678"
    assert r.json()["holder"] == "ALI VALIYEV"
    assert CARD not in client.get(f"{API}/host/earnings", headers=host["headers"]).text
    assert last_note(host)[0] == "payout.card_changed"
    assert CARD not in str(sql("SELECT data FROM audit_logs"))
    url = f"{API}/admin/payouts/due/{host['id']}"
    detail = client.get(url, headers=admin["headers"]).json()
    assert detail["card"]["number"] == CARD and detail["amount"] == PAYOUT
    assert client.get(url, headers=host["headers"]).status_code == 403


@pytest.mark.parametrize("number", ["860012341234567", "86001234123456789", "8600abcd12345678", "٨٦٠٠١٢٣٤١٢٣٤٥٦٧٨"])
def test_wrong_card_number(client, host, number):
    assert set_card(client, host, number=number).status_code == 422


def test_access(client, host, renter, admin, done):
    set_card(client, host)
    assert client.get(f"{API}/host/earnings", headers=renter["headers"]).status_code == 403
    assert set_card(client, renter).status_code == 403
    assert pay(client, host, host).status_code == 403
    assert client.get(f"{API}/admin/payouts", headers=host["headers"]).status_code == 403


def test_admin_cannot_pay_himself(client, host, done):
    set_card(client, host)
    sql("INSERT INTO user_roles (user_id, role) VALUES (%s, 'ADMIN')", host["id"])
    assert error_code(pay(client, host, host)) == "CONFLICT_OF_INTEREST"


def test_host_without_a_card_is_reminded_once(client, host, done):
    async def run():
        async with SessionLocal() as db:
            return await remind_cards(db)

    assert (asyncio.run(run()), asyncio.run(run())) == (1, 0)
    assert last_note(host)[0] == "payout.card_needed"
    set_card(client, host)
    sql("DELETE FROM notifications")
    assert asyncio.run(run()) == 0
