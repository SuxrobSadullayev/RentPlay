"""Bronlar: narx, yaratish, host javobi, bekor qilish, muddat, kunlar bilan bog'liqlik."""

import asyncio
import uuid
from datetime import UTC, datetime, timedelta

import psycopg
import pytest

from app.cli import main as cli_main
from app.core.clock import today
from app.core.database import SessionLocal
from app.modules.availability.service import DatesUnavailable
from app.modules.bookings.models import Fulfillment
from app.modules.bookings.schemas import BookingCreateIn
from app.modules.bookings.service import BookingService, end_of_day
from app.modules.users.models import User
from tests.conftest import sql
from tests.helpers import API, error_code, make_user
from tests.test_listings import ADMIN_PHONE, HOST_PHONE, publish, seeded  # noqa: F401

RENTER_PHONE = "+998906666666"
RENTER2_PHONE = "+998907777777"
DAILY = 150_000_00  # tiyin


def day(n: int) -> str:
    return (today() + timedelta(days=n)).isoformat()


@pytest.fixture
def host(client, sms):
    return make_user(client, sms, HOST_PHONE, roles=("HOST",), first_name="Ali")


@pytest.fixture
def admin(client, sms):
    return make_user(client, sms, ADMIN_PHONE, roles=("ADMIN",))


@pytest.fixture
def renter(client, sms):
    return make_user(client, sms, RENTER_PHONE, first_name="Vali")


@pytest.fixture
def listing(client, host, admin):
    return publish(client, host, admin, daily_price=DAILY, deposit_amount=1_000_000_00,
                   delivery_available=True, delivery_price=30_000_00, max_rental_days=10)


def quote(client, listing, start, end, fulfillment="PICKUP"):
    return client.post(f"{API}/bookings/quote", json={
        "listing_id": listing["id"], "start_date": day(start), "end_date": day(end), "fulfillment": fulfillment})


def book(client, user, listing, start=5, end=7, fulfillment="PICKUP", expected=None, **extra):
    if expected is None:
        q = quote(client, listing, start, end, fulfillment)
        expected = q.json()["total_amount"] if q.status_code == 200 else 0
    body = {"listing_id": listing["id"], "start_date": day(start), "end_date": day(end),
            "fulfillment": fulfillment, "expected_total": expected, **extra}
    return client.post(f"{API}/bookings", json=body, headers=user["headers"])


def act(client, user, booking_id, action, **body):
    return client.post(f"{API}/bookings/{booking_id}/{action}", json=body or None, headers=user["headers"])


def get(client, user, booking_id):
    return client.get(f"{API}/bookings/{booking_id}", headers=user["headers"])


def busy_days() -> int:
    return sql("SELECT count(*) FROM listing_busy_days")[0][0]


# ------------------------------------------------------------- narx

def test_quote_breakdown(client, listing):
    r = quote(client, listing, 5, 7)  # token shart emas
    assert r.status_code == 200
    assert r.json() == {"days": 3, "daily_price": DAILY, "rental_amount": 3 * DAILY, "delivery_fee": 0,
                        "total_amount": 3 * DAILY, "deposit_amount": 1_000_000_00}
    r = quote(client, listing, 5, 7, "DELIVERY")
    assert r.json()["delivery_fee"] == 30_000_00
    assert r.json()["total_amount"] == 3 * DAILY + 30_000_00


@pytest.mark.parametrize("start,end,code", [
    (-1, 2, "INVALID_DATES"),  # o'tgan kun
    (1, 11, "RENTAL_TOO_LONG"),  # 11 kun > max 10
])
def test_quote_rejects_bad_dates(client, listing, start, end, code):
    assert error_code(quote(client, listing, start, end)) == code


def test_min_rental_days(client, host, listing):
    client.patch(f"{API}/listings/{listing['id']}", json={"min_rental_days": 3}, headers=host["headers"])
    assert error_code(quote(client, listing, 5, 6)) == "RENTAL_TOO_SHORT"


# ------------------------------------------------------------- yaratish

def test_create_booking(client, host, renter, listing):
    r = book(client, renter, listing, 5, 7)
    assert r.status_code == 201, r.text
    b = r.json()
    assert b["status"] == "PENDING_HOST"
    assert b["days"] == 3 and b["total_amount"] == 3 * DAILY
    assert b["host"]["first_name"] == "Ali"
    # Renter komissiyani va host'ga tushadigan summani ko'rmaydi.
    assert b["commission_amount"] is None and b["host_payout_amount"] is None
    assert b["contacts"] is None
    assert [(e["to_status"], e["actor"]) for e in b["events"]] == [("PENDING_HOST", "RENTER")]
    assert busy_days() == 3  # kunlar darhol band

    # Host o'z ko'rinishida komissiyani ko'radi: 450 000 so'mning 10% i.
    as_host = get(client, host, b["id"]).json()
    assert as_host["commission_amount"] == 45_000_00
    assert as_host["host_payout_amount"] == 3 * DAILY - 45_000_00


def test_host_response_deadline(client, renter, listing):
    b = book(client, renter, listing, 5, 7).json()
    expires = datetime.fromisoformat(b["expires_at"])
    assert timedelta(hours=23) < expires - datetime.now(UTC) <= timedelta(hours=24)


def test_deadline_capped_by_start_day(client, renter, listing):
    """Bugun boshlanadigan ijara: host ertaga emas, bugun kun oxirigacha javob berishi kerak."""
    b = book(client, renter, listing, 0, 1).json()
    assert datetime.fromisoformat(b["expires_at"]) <= end_of_day(today())


def test_price_changed_rejected(client, host, renter, listing):
    expected = quote(client, listing, 5, 7).json()["total_amount"]
    client.patch(f"{API}/listings/{listing['id']}", json={"daily_price": 200_000_00}, headers=host["headers"])
    r = book(client, renter, listing, 5, 7, expected=expected)
    assert r.status_code == 409
    assert error_code(r) == "PRICE_CHANGED"
    assert "600000 so'm" in r.json()["error"]["message"]
    assert sql("SELECT count(*) FROM bookings")[0][0] == 0


def test_overlapping_booking_rejected_and_nothing_left_behind(client, sms, renter, listing):
    assert book(client, renter, listing, 5, 7).status_code == 201
    renter2 = make_user(client, sms, RENTER2_PHONE)
    r = book(client, renter2, listing, 7, 9)
    assert r.status_code == 409
    assert error_code(r) == "DATES_UNAVAILABLE"
    # Bron qatori ham, tarix ham qolmadi — hammasi bitta tranzaksiyada bekor bo'ldi.
    assert sql("SELECT count(*) FROM bookings")[0][0] == 1
    assert sql("SELECT count(*) FROM booking_events")[0][0] == 1
    assert busy_days() == 3


def test_host_blocked_dates_cannot_be_booked(client, host, renter, listing):
    client.post(f"{API}/host/listings/{listing['id']}/availability", headers=host["headers"],
                json={"start_date": day(6), "end_date": day(6)})
    assert error_code(book(client, renter, listing, 5, 7)) == "DATES_UNAVAILABLE"


def test_cannot_book_own_listing(client, host, listing):
    r = book(client, host, listing)
    assert r.status_code == 403
    assert error_code(r) == "OWN_LISTING"


def test_cannot_book_paused_listing(client, host, renter, listing):
    client.post(f"{API}/listings/{listing['id']}/pause", headers=host["headers"])
    assert book(client, renter, listing, expected=1).status_code == 404


def test_delivery_rules(client, host, renter, listing):
    assert book(client, renter, listing, fulfillment="DELIVERY").status_code == 422  # manzilsiz
    r = book(client, renter, listing, fulfillment="DELIVERY", delivery_address="Yunusobod 4-kvartal, 7-uy")
    assert r.status_code == 201
    assert r.json()["delivery_fee"] == 30_000_00
    client.patch(f"{API}/listings/{listing['id']}", json={"delivery_available": False}, headers=host["headers"])
    r = book(client, renter, listing, 10, 11, fulfillment="DELIVERY", delivery_address="Yunusobod 4-kvartal",
             expected=1)
    assert error_code(r) == "FULFILLMENT_NOT_AVAILABLE"


def test_pending_limit(client, renter, listing):
    for start in (1, 3, 5):
        assert book(client, renter, listing, start, start).status_code == 201
    r = book(client, renter, listing, 7, 7)
    assert r.status_code == 409
    assert error_code(r) == "TOO_MANY_PENDING"


def test_guest_cannot_book(client, listing):
    assert client.post(f"{API}/bookings", json={}).status_code in (401, 422)
    r = client.post(f"{API}/bookings", json={"listing_id": listing["id"], "start_date": day(1),
                                              "end_date": day(2), "expected_total": 1})
    assert r.status_code == 401


# ------------------------------------------------------------- host javobi

def test_approve(client, host, renter, listing):
    b = book(client, renter, listing).json()
    r = act(client, host, b["id"], "approve")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "HOST_APPROVED"
    assert body["contacts"] is None  # to'lovgacha kontakt ochilmaydi
    expires = datetime.fromisoformat(body["expires_at"])
    assert expires - datetime.now(UTC) <= timedelta(hours=12)  # to'lov muddati
    assert [e["to_status"] for e in body["events"]] == ["PENDING_HOST", "HOST_APPROVED"]


def test_only_host_can_approve(client, sms, renter, listing):
    b = book(client, renter, listing).json()
    r = act(client, renter, b["id"], "approve")
    assert r.status_code == 403 and error_code(r) == "HOST_ONLY"
    stranger = make_user(client, sms, RENTER2_PHONE)
    assert act(client, stranger, b["id"], "approve").status_code == 404
    assert get(client, stranger, b["id"]).status_code == 404


def test_reject_frees_dates(client, sms, host, renter, listing):
    b = book(client, renter, listing).json()
    assert act(client, host, b["id"], "reject").status_code == 422  # sababsiz
    r = act(client, host, b["id"], "reject", reason="O'sha kunlari shaharda bo'lmayman")
    assert r.json()["status"] == "REJECTED"
    assert r.json()["rejection_reason"] == "O'sha kunlari shaharda bo'lmayman"
    assert busy_days() == 0
    renter2 = make_user(client, sms, RENTER2_PHONE)
    assert book(client, renter2, listing).status_code == 201  # o'sha kunlar endi bo'sh


def test_cannot_reject_after_approve(client, host, renter, listing):
    b = book(client, renter, listing).json()
    act(client, host, b["id"], "approve")
    r = act(client, host, b["id"], "reject", reason="Fikrimdan qaytdim")
    assert r.status_code == 409
    assert error_code(r) == "BOOKING_STATUS_CONFLICT"


# ------------------------------------------------------------- bekor qilish

@pytest.mark.parametrize("who,approved", [("renter", False), ("renter", True), ("host", False), ("host", True)])
def test_cancel_before_payment(client, host, renter, listing, who, approved):
    b = book(client, renter, listing).json()
    if approved:
        act(client, host, b["id"], "approve")
    user = renter if who == "renter" else host
    r = act(client, user, b["id"], "cancel", reason="Rejalar o'zgardi")
    assert r.status_code == 200
    assert r.json()["status"] == "CANCELLED"
    assert r.json()["cancelled_by"] == who.upper()
    assert r.json()["expires_at"] is None
    assert busy_days() == 0
    assert act(client, user, b["id"], "cancel").status_code == 409  # ikkinchi marta


def test_cannot_cancel_after_payment_yet(client, renter, listing):
    b = book(client, renter, listing).json()
    sql("UPDATE bookings SET status = 'PAID', expires_at = NULL WHERE id = %s", b["id"])
    assert act(client, renter, b["id"], "cancel").status_code == 409


# ------------------------------------------------------------- muddat (EXPIRED)

def expire_now(booking_id: str) -> None:
    sql("UPDATE bookings SET expires_at = now() - interval '1 minute' WHERE id = %s", booking_id)


def test_overdue_booking_expires_on_read(client, renter, listing):
    b = book(client, renter, listing).json()
    expire_now(b["id"])
    r = get(client, renter, b["id"])
    assert r.json()["status"] == "EXPIRED"
    assert r.json()["events"][-1]["actor"] == "SYSTEM"
    assert busy_days() == 0


def test_cannot_approve_expired(client, host, renter, listing):
    b = book(client, renter, listing).json()
    expire_now(b["id"])
    r = act(client, host, b["id"], "approve")
    assert r.status_code == 409
    assert error_code(r) == "BOOKING_EXPIRED"
    # Xato qaytgan bo'lsa ham, EXPIRED holati saqlangan.
    assert sql("SELECT status FROM bookings WHERE id = %s", b["id"])[0][0] == "EXPIRED"


def test_expired_hold_does_not_block_new_booking(client, sms, renter, listing):
    b = book(client, renter, listing).json()
    expire_now(b["id"])  # hali hech kim o'qimagan — kunlar formal band
    renter2 = make_user(client, sms, RENTER2_PHONE)
    assert book(client, renter2, listing).status_code == 201
    assert sql("SELECT status FROM bookings WHERE id = %s", b["id"])[0][0] == "EXPIRED"


def test_unpaid_approved_booking_expires(client, host, renter, listing):
    b = book(client, renter, listing).json()
    act(client, host, b["id"], "approve")
    expire_now(b["id"])
    assert get(client, host, b["id"]).json()["status"] == "EXPIRED"


def test_cli_expires_all(client, renter, listing):
    ids = [book(client, renter, listing, s, s).json()["id"] for s in (1, 3)]
    for i in ids:
        expire_now(i)
    cli_main(["expire-bookings"])
    assert {r[0] for r in sql("SELECT status FROM bookings")} == {"EXPIRED"}
    assert busy_days() == 0


def test_expired_pending_does_not_count_towards_limit(client, renter, listing):
    for start in (1, 3, 5):
        b = book(client, renter, listing, start, start).json()
    expire_now(b["id"])
    assert book(client, renter, listing, 7, 7).status_code == 201


# ------------------------------------------------------------- ro'yxatlar va kontaktlar

def test_lists_for_renter_and_host(client, host, renter, listing):
    b = book(client, renter, listing).json()
    mine = client.get(f"{API}/bookings", headers=renter["headers"]).json()
    assert [x["id"] for x in mine["items"]] == [b["id"]]
    incoming = client.get(f"{API}/bookings", params={"as_party": "HOST"}, headers=host["headers"]).json()
    assert [x["id"] for x in incoming["items"]] == [b["id"]]
    assert client.get(f"{API}/bookings", headers=host["headers"]).json()["total"] == 0  # host renter sifatida


def test_contacts_visible_only_after_payment(client, host, renter, listing):
    b = book(client, renter, listing).json()
    act(client, host, b["id"], "approve")
    assert get(client, renter, b["id"]).json()["contacts"] is None
    sql("UPDATE bookings SET status = 'PAID', expires_at = NULL WHERE id = %s", b["id"])
    contacts = get(client, renter, b["id"]).json()["contacts"]
    assert contacts == {"host_phone": HOST_PHONE, "renter_phone": RENTER_PHONE,
                        "pickup_address": "Chilonzor 9-kvartal, 12-uy"}


# ------------------------------------------------------------- e'lon bilan bog'liqlik

def test_cannot_archive_listing_with_live_booking(client, host, renter, listing):
    b = book(client, renter, listing).json()
    r = client.delete(f"{API}/listings/{listing['id']}", headers=host["headers"])
    assert r.status_code == 409
    assert error_code(r) == "LISTING_HAS_BOOKINGS"
    act(client, renter, b["id"], "cancel")
    assert client.delete(f"{API}/listings/{listing['id']}", headers=host["headers"]).status_code == 204


def test_overdue_booking_does_not_block_archive(client, host, renter, listing):
    b = book(client, renter, listing).json()
    expire_now(b["id"])
    assert client.delete(f"{API}/listings/{listing['id']}", headers=host["headers"]).status_code == 204


def test_booking_keeps_price_snapshot(client, host, renter, listing):
    b = book(client, renter, listing).json()
    client.patch(f"{API}/listings/{listing['id']}", json={"daily_price": 999_000_00}, headers=host["headers"])
    assert get(client, renter, b["id"]).json()["total_amount"] == 3 * DAILY


# ------------------------------------------------------------- DB kafolatlari

def test_db_rejects_inconsistent_amounts(client, renter, listing):
    b = book(client, renter, listing).json()
    with pytest.raises(psycopg.errors.CheckViolation):
        sql("UPDATE bookings SET total_amount = total_amount + 100 WHERE id = %s", b["id"])


def test_parallel_bookings_only_one_wins(client, sms, renter, listing):
    """Ikki renter bir vaqtda bir xil kunlarni bron qiladi — faqat bittasi muvaffaqiyatli."""
    renter2 = make_user(client, sms, RENTER2_PHONE)
    total = quote(client, listing, 5, 7).json()["total_amount"]
    data = BookingCreateIn(listing_id=uuid.UUID(listing["id"]), start_date=day(5), end_date=day(7),
                           fulfillment=Fulfillment.PICKUP, expected_total=total)

    async def attempt(user_id: str):
        async with SessionLocal() as session:
            user = await session.get(User, uuid.UUID(user_id))
            await BookingService(session).create(user, data)

    async def race():
        return await asyncio.gather(attempt(renter["id"]), attempt(renter2["id"]), return_exceptions=True)

    results = asyncio.run(race())
    assert sum(r is None for r in results) == 1, results
    assert sum(isinstance(r, DatesUnavailable) for r in results) == 1, results
    assert sql("SELECT count(*) FROM bookings")[0][0] == 1
