"""To'lovlar: Payme Merchant API protokoli, idempotency, daftar (ledger), muddatlar."""

import asyncio
import base64
import uuid

import psycopg
import pytest

from app.core.database import SessionLocal
from app.modules.payments.payme import TRANSACTION_TIMEOUT_MS, PaymeService
from tests.conftest import sql
from tests.helpers import API, error_code, make_user
from tests.test_bookings import (  # noqa: F401
    ADMIN_PHONE,
    DAILY,
    HOST_PHONE,
    RENTER_PHONE,
    act,
    book,
    busy_days,
    get,
    publish,
    seeded,
)

AUTH = {"Authorization": "Basic " + base64.b64encode(b"Paycom:test-payme-key").decode()}
TOTAL = 3 * DAILY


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
    return publish(client, host, admin, daily_price=DAILY)


@pytest.fixture
def booking(client, host, renter, listing):
    """To'lovga tayyor bron: yaratilgan → host tasdiqlagan → renter "To'lash"ni bosgan."""
    b = book(client, renter, listing, 5, 7).json()
    assert act(client, host, b["id"], "approve").status_code == 200
    r = client.post(f"{API}/bookings/{b['id']}/pay", headers=renter["headers"])
    assert r.status_code == 200, r.text
    return r.json()["booking"]


def payme(client, method, params, headers=AUTH, request_id=1) -> dict:
    r = client.post(f"{API}/payments/payme", json={"method": method, "params": params, "id": request_id},
                    headers=headers)
    assert r.status_code == 200  # Payme protokoli: har doim 200
    return r.json()


def account(booking) -> dict:
    return {"booking_id": booking["id"]}


def create(client, booking, payme_id="payme-tx-1", amount=TOTAL, time=1_700_000_000_000) -> dict:
    return payme(client, "CreateTransaction",
                 {"id": payme_id, "time": time, "amount": amount, "account": account(booking)})


def perform(client, payme_id="payme-tx-1") -> dict:
    return payme(client, "PerformTransaction", {"id": payme_id})


def cancel(client, payme_id="payme-tx-1", reason=5) -> dict:
    return payme(client, "CancelTransaction", {"id": payme_id, "reason": reason})


def booking_status(booking) -> str:
    return sql("SELECT status FROM bookings WHERE id = %s", booking["id"])[0][0]


def ledger_by_group() -> dict:
    groups: dict = {}
    for group, amount in sql("SELECT entry_group, amount FROM ledger_entries"):
        groups.setdefault(group, []).append(amount)
    return groups


# ------------------------------------------------------------- to'lovni boshlash

def test_pay_returns_checkout_url(client, host, renter, listing):
    b = book(client, renter, listing, 5, 7).json()
    act(client, host, b["id"], "approve")
    r = client.post(f"{API}/bookings/{b['id']}/pay", headers=renter["headers"])
    body = r.json()
    assert body["booking"]["status"] == "AWAITING_PAYMENT"
    assert body["amount"] == TOTAL
    encoded = body["checkout_url"].removeprefix("https://checkout.test.paycom.uz/")
    params = base64.b64decode(encoded).decode()
    assert f"m=test-merchant;ac.booking_id={b['id']};a={TOTAL};" in params
    # Qayta bosish — xato emas, o'sha holat.
    again = client.post(f"{API}/bookings/{b['id']}/pay", headers=renter["headers"])
    assert again.status_code == 200
    assert [e["to_status"] for e in again.json()["booking"]["events"]].count("AWAITING_PAYMENT") == 1


def test_only_renter_pays_and_only_after_approval(client, host, renter, listing):
    b = book(client, renter, listing, 5, 7).json()
    assert client.post(f"{API}/bookings/{b['id']}/pay", headers=renter["headers"]).status_code == 409
    act(client, host, b["id"], "approve")
    r = client.post(f"{API}/bookings/{b['id']}/pay", headers=host["headers"])
    assert r.status_code == 403 and error_code(r) == "RENTER_ONLY"


# ------------------------------------------------------------- protokol va xavfsizlik

@pytest.mark.parametrize("headers", [
    {},  # sarlavha yo'q
    {"Authorization": "Basic " + base64.b64encode(b"Paycom:wrong-key").decode()},
    {"Authorization": "Basic !!!not-base64"},
    {"Authorization": "Bearer something"},
])
def test_auth_required(client, booking, headers):
    r = payme(client, "CheckPerformTransaction", {"amount": TOTAL, "account": account(booking)}, headers=headers)
    assert r["error"]["code"] == -32504
    assert set(r["error"]["message"]) == {"uz", "ru", "en"}
    assert sql("SELECT count(*) FROM payment_events")[0][0] == 1  # rad etilgan so'rov ham qayd etiladi


def test_malformed_requests(client):
    r = client.post(f"{API}/payments/payme", content=b"{not json", headers=AUTH)
    assert r.status_code == 200 and r.json()["error"]["code"] == -32700
    assert payme(client, "DropDatabase", {})["error"]["code"] == -32601
    assert payme(client, "CheckTransaction", {"id": 123})["error"]["code"] == -32600


def test_check_perform(client, booking):
    r = payme(client, "CheckPerformTransaction", {"amount": TOTAL, "account": account(booking)}, request_id=77)
    assert r == {"id": 77, "result": {"allow": True}}


@pytest.mark.parametrize("amount,booking_id,code", [
    (TOTAL - 100, None, -31001),  # 1 so'm kam
    (TOTAL, "not-a-uuid", -31050),
    (TOTAL, str(uuid.uuid4()), -31050),  # bunday bron yo'q
])
def test_check_perform_errors(client, booking, amount, booking_id, code):
    acc = {"booking_id": booking_id or booking["id"]}
    r = payme(client, "CheckPerformTransaction", {"amount": amount, "account": acc})
    assert r["error"]["code"] == code


def test_cannot_pay_unapproved_booking(client, renter, listing):
    b = book(client, renter, listing, 10, 11).json()  # PENDING_HOST
    r = payme(client, "CheckPerformTransaction", {"amount": b["total_amount"], "account": {"booking_id": b["id"]}})
    assert r["error"]["code"] == -31051


# ------------------------------------------------------------- muvaffaqiyatli to'lov

def test_full_payment_flow(client, renter, booking):
    r = create(client, booking)["result"]
    assert r["state"] == 1
    assert booking_status(booking) == "AWAITING_PAYMENT"  # pul hali yechilmagan

    r = perform(client)["result"]
    assert r["state"] == 2 and r["perform_time"] > 0
    assert booking_status(booking) == "PAID"
    assert sql("SELECT status FROM payments")[0][0] == "SUCCESS"

    # To'lovdan keyin kontaktlar ochiladi.
    assert get(client, renter, booking["id"]).json()["contacts"]["host_phone"] == HOST_PHONE

    # Daftar: 3 qator, yig'indisi 0.
    groups = ledger_by_group()
    assert len(groups) == 1
    (amounts,) = groups.values()
    assert sorted(amounts) == sorted([TOTAL, -(TOTAL - 45_000_00), -45_000_00])
    assert sum(amounts) == 0


def test_create_is_idempotent(client, booking):
    first = create(client, booking)["result"]
    second = create(client, booking)["result"]  # Payme javobni olmadi va qayta yubordi
    assert first == second
    assert sql("SELECT count(*) FROM payments")[0][0] == 1


def test_perform_is_idempotent(client, booking):
    create(client, booking)
    first = perform(client)["result"]
    second = perform(client)["result"]
    assert first == second
    assert sql("SELECT count(*) FROM ledger_entries")[0][0] == 3  # ikkinchi marta yozilmadi
    paid_events = sql("SELECT count(*) FROM booking_events WHERE booking_id = %s AND to_status = 'PAID'",
                      booking["id"])[0][0]
    assert paid_events == 1


def test_second_transaction_while_first_pending(client, booking):
    create(client, booking, "payme-tx-1")
    r = create(client, booking, "payme-tx-2")
    assert r["error"]["code"] == -31099
    assert r["error"]["data"] == "booking_id"


def test_create_with_wrong_amount(client, booking):
    assert create(client, booking, amount=TOTAL + 100)["error"]["code"] == -31001
    assert sql("SELECT count(*) FROM payments")[0][0] == 0


def test_unknown_transaction(client):
    assert perform(client, "nope")["error"]["code"] == -31003
    assert cancel(client, "nope")["error"]["code"] == -31003
    assert payme(client, "CheckTransaction", {"id": "nope"})["error"]["code"] == -31003


# ------------------------------------------------------------- bekor qilish va qaytarish

def test_cancel_before_perform(client, booking):
    create(client, booking)
    r = cancel(client, reason=3)["result"]
    assert r["state"] == -1
    assert cancel(client)["result"] == r  # takroriy — o'sha javob
    assert booking_status(booking) == "AWAITING_PAYMENT"  # renter qayta urinishi mumkin
    assert create(client, booking, "payme-tx-2")["result"]["state"] == 1  # yangi tranzaksiya ochiladi
    assert perform(client, "payme-tx-1")["error"]["code"] == -31008  # bekor qilinganni bajarib bo'lmaydi


def test_cancelled_transaction_cannot_be_recreated(client, booking):
    create(client, booking)
    cancel(client)
    assert create(client, booking)["error"]["code"] == -31008  # o'sha Payme ID bilan


def test_refund_after_perform(client, booking):
    create(client, booking)
    perform(client)
    r = cancel(client, reason=5)["result"]
    assert r["state"] == -2
    assert booking_status(booking) == "REFUNDED"
    assert sql("SELECT status FROM payments")[0][0] == "REFUNDED"
    assert busy_days() == 0  # kunlar bo'shadi
    groups = ledger_by_group()
    assert len(groups) == 2  # to'lov + teskari yozuv
    assert all(sum(a) == 0 for a in groups.values())
    # Qaytarishdan keyin HAR BIR hisob qoldig'i 0: platforma ham, host ham hech narsa olmaydi.
    balances = dict(sql("SELECT account, sum(amount)::bigint FROM ledger_entries GROUP BY account"))
    assert balances == {"PROVIDER_CLEARING": 0, "HOST_PAYABLE": 0, "PLATFORM_REVENUE": 0}


def test_no_refund_after_handover(client, booking):
    create(client, booking)
    perform(client)
    sql("UPDATE bookings SET status = 'ACTIVE' WHERE id = %s", booking["id"])  # konsol renter qo'lida
    assert cancel(client)["error"]["code"] == -31007
    assert sql("SELECT provider_state FROM payments")[0][0] == 2


def test_transaction_timeout(client, booking):
    create(client, booking)
    sql("UPDATE payments SET create_time = create_time - %s", TRANSACTION_TIMEOUT_MS + 1000)
    r = perform(client)
    assert r["error"]["code"] == -31008
    # Xato qaytgan bo'lsa ham, bekor qilinishi saqlangan (reason 4 — timeout).
    assert sql("SELECT provider_state, cancel_reason, status FROM payments")[0] == (-1, 4, "CANCELLED")
    assert booking_status(booking) == "AWAITING_PAYMENT"


def test_check_transaction_and_statement(client, booking):
    create(client, booking, time=1_700_000_000_000)
    perform(client)
    r = payme(client, "CheckTransaction", {"id": "payme-tx-1"})["result"]
    assert r["state"] == 2 and r["cancel_time"] == 0 and r["reason"] is None
    st = payme(client, "GetStatement", {"from": 1_600_000_000_000, "to": 1_800_000_000_000})["result"]
    assert [t["id"] for t in st["transactions"]] == ["payme-tx-1"]
    assert st["transactions"][0]["account"] == {"booking_id": booking["id"]}
    assert payme(client, "GetStatement", {"from": 0, "to": 1})["result"] == {"transactions": []}


# ------------------------------------------------------------- bron muddati bilan bog'liqlik

def expire_booking(booking) -> None:
    sql("UPDATE bookings SET expires_at = now() - interval '1 minute' WHERE id = %s", booking["id"])


def test_open_payment_keeps_booking_alive(client, renter, booking):
    """Renter Payme sahifasida karta kiritayotgan paytda bron muddati tugasa ham, bron yopilmaydi."""
    create(client, booking)
    expire_booking(booking)
    assert get(client, renter, booking["id"]).json()["status"] == "AWAITING_PAYMENT"
    from app.cli import main as cli_main
    cli_main(["expire-bookings"])
    assert booking_status(booking) == "AWAITING_PAYMENT"
    assert perform(client)["result"]["state"] == 2  # to'lov o'tadi
    assert booking_status(booking) == "PAID"


def test_overdue_booking_without_payment_cannot_be_paid(client, booking):
    expire_booking(booking)
    r = payme(client, "CheckPerformTransaction", {"amount": TOTAL, "account": account(booking)})
    assert r["error"]["code"] == -31051


def test_cannot_cancel_booking_while_payment_open(client, renter, booking):
    create(client, booking)
    r = act(client, renter, booking["id"], "cancel")
    assert r.status_code == 409 and error_code(r) == "PAYMENT_IN_PROGRESS"
    cancel(client)  # Payme tranzaksiyani yopdi
    assert act(client, renter, booking["id"], "cancel").json()["status"] == "CANCELLED"


def test_cannot_archive_listing_with_open_payment(client, host, listing, booking):
    create(client, booking)
    expire_booking(booking)
    r = client.delete(f"{API}/listings/{listing['id']}", headers=host["headers"])
    assert error_code(r) == "LISTING_HAS_BOOKINGS"


# ------------------------------------------------------------- DB kafolatlari

def test_ledger_is_append_only(client, booking):
    create(client, booking)
    perform(client)
    with pytest.raises(psycopg.errors.RaiseException):
        sql("UPDATE ledger_entries SET amount = 0")
    with pytest.raises(psycopg.errors.RaiseException):
        sql("DELETE FROM ledger_entries")
    assert sql("SELECT count(*) FROM ledger_entries")[0][0] == 3


def test_every_request_is_logged(client, booking):
    create(client, booking)
    perform(client)
    perform(client, "nope")
    rows = sql("SELECT method, response ? 'error' FROM payment_events ORDER BY created_at")
    assert rows == [("CreateTransaction", False), ("PerformTransaction", False), ("PerformTransaction", True)]


def test_parallel_perform_pays_once(client, booking):
    """Payme bir xil PerformTransaction'ni bir vaqtda ikki marta yuborsa ham — bitta to'lov, 3 qator daftar."""
    create(client, booking)
    request = {"method": "PerformTransaction", "params": {"id": "payme-tx-1"}, "id": 1}

    async def attempt():
        async with SessionLocal() as session:
            return await PaymeService(session).handle(request, authorized=True, ip=None)

    async def race():
        return await asyncio.gather(attempt(), attempt())

    first, second = asyncio.run(race())
    assert first["result"] == second["result"]
    assert sql("SELECT count(*) FROM ledger_entries")[0][0] == 3
    assert booking_status(booking) == "PAID"
