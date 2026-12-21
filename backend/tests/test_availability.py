"""Kalendar: kunlarni yopish, ommaviy kalendar, ikki marta band qilishdan himoya, katalog sana filtri."""

import asyncio
import uuid
from datetime import timedelta

import psycopg
import pytest

from app.core.clock import today
from app.core.database import SessionLocal
from app.modules.availability.models import BlockKind
from app.modules.availability.service import AvailabilityService, DatesUnavailable
from tests.conftest import sql
from tests.helpers import API, error_code, make_user
from tests.test_listings import ADMIN_PHONE, HOST_PHONE, OTHER_HOST_PHONE, create, publish, seeded  # noqa: F401


def day(n: int) -> str:
    """Bugundan n kun keyin (Toshkent vaqti), ISO formatda."""
    return (today() + timedelta(days=n)).isoformat()


@pytest.fixture
def host(client, sms):
    return make_user(client, sms, HOST_PHONE, roles=("HOST",))


@pytest.fixture
def admin(client, sms):
    return make_user(client, sms, ADMIN_PHONE, roles=("ADMIN",))


@pytest.fixture
def listing(client, host, admin):
    return publish(client, host, admin)


def block(client, user, listing_id, start: int, end: int, note=None):
    return client.post(f"{API}/host/listings/{listing_id}/availability", headers=user["headers"],
                       json={"start_date": day(start), "end_date": day(end), "note": note})


def calendar(client, listing_id, **params):
    return client.get(f"{API}/listings/{listing_id}/availability", params=params)


# ------------------------------------------------------------- kunlarni yopish

def test_block_dates_and_public_calendar(client, host, listing):
    r = block(client, host, listing["id"], 5, 7, note="Ta'tildaman")
    assert r.status_code == 201
    assert r.json()["kind"] == "HOST_BLOCK"
    assert sql("SELECT count(*) FROM listing_busy_days")[0][0] == 3  # 5, 6, 7 — ikkala chet ham kiradi

    body = calendar(client, listing["id"]).json()  # token yo'q
    assert body["from_date"] == day(0)
    assert body["busy"] == [{"start_date": day(5), "end_date": day(7)}]
    assert "Ta'tildaman" not in str(body)  # izoh — host'ning shaxsiy ma'lumoti


def test_overlapping_block_rejected_with_dates(client, host, listing):
    block(client, host, listing["id"], 5, 7)
    r = block(client, host, listing["id"], 7, 10)
    assert r.status_code == 409
    assert error_code(r) == "DATES_UNAVAILABLE"
    expected = (today() + timedelta(days=7)).strftime("%d.%m")
    assert expected in r.json()["error"]["message"]
    assert sql("SELECT count(*) FROM availability_blocks")[0][0] == 1  # yarim-yozilgan blok qolmadi
    assert sql("SELECT count(*) FROM listing_busy_days")[0][0] == 3


def test_adjacent_blocks_allowed_and_merged_in_calendar(client, host, listing):
    assert block(client, host, listing["id"], 5, 7).status_code == 201
    assert block(client, host, listing["id"], 8, 9).status_code == 201  # 7 dan keyingi kun — tegmaydi
    assert calendar(client, listing["id"]).json()["busy"] == [{"start_date": day(5), "end_date": day(9)}]


@pytest.mark.parametrize("start,end,status,code", [
    (-1, 2, 400, "INVALID_DATES"),  # o'tgan kun
    (360, 370, 400, "INVALID_DATES"),  # 365 kundan uzoq
    (5, 4, 422, None),  # tugash boshlanishdan oldin
    (1, 200, 422, None),  # 180 kundan uzun blok
])
def test_invalid_block_dates(client, host, listing, start, end, status, code):
    r = block(client, host, listing["id"], start, end)
    assert r.status_code == status
    if code:
        assert error_code(r) == code


def test_today_can_be_blocked(client, host, listing):
    assert block(client, host, listing["id"], 0, 0).status_code == 201


def test_remove_block_frees_days(client, host, listing):
    block_id = block(client, host, listing["id"], 5, 7).json()["id"]
    r = client.delete(f"{API}/host/listings/{listing['id']}/availability/{block_id}", headers=host["headers"])
    assert r.status_code == 204
    assert sql("SELECT count(*) FROM listing_busy_days")[0][0] == 0  # CASCADE
    assert calendar(client, listing["id"]).json()["busy"] == []


def test_host_cannot_remove_booking_block(client, host, listing):
    block_id = block(client, host, listing["id"], 5, 7).json()["id"]
    sql("UPDATE availability_blocks SET kind = 'BOOKING' WHERE id = %s", block_id)
    r = client.delete(f"{API}/host/listings/{listing['id']}/availability/{block_id}", headers=host["headers"])
    assert r.status_code == 409
    assert error_code(r) == "BLOCK_IS_BOOKING"


def test_host_list_shows_notes_and_hides_past(client, host, listing):
    block(client, host, listing["id"], 5, 7, note="Ta'mir")
    # O'tgan blok (to'g'ridan-to'g'ri bazaga, chunki API o'tgan kunni qabul qilmaydi).
    sql("INSERT INTO availability_blocks (id, listing_id, kind, start_date, end_date) "
        "VALUES (%s, %s, 'HOST_BLOCK', current_date - 10, current_date - 8)", uuid.uuid4(), listing["id"])
    r = client.get(f"{API}/host/listings/{listing['id']}/availability", headers=host["headers"])
    assert [(b["start_date"], b["note"]) for b in r.json()] == [(day(5), "Ta'mir")]


def test_draft_listing_calendar_can_be_prepared(client, host):
    draft = create(client, host)
    assert block(client, host, draft["id"], 1, 2).status_code == 201  # e'lon chiqmasdan oldin ham
    assert calendar(client, draft["id"]).status_code == 404  # lekin ommaga ko'rinmaydi


def test_archived_listing_calendar_locked(client, host, listing):
    client.delete(f"{API}/listings/{listing['id']}", headers=host["headers"])
    assert block(client, host, listing["id"], 1, 2).status_code == 409


def test_other_host_and_renter(client, sms, host, listing):
    other = make_user(client, sms, OTHER_HOST_PHONE, roles=("HOST",))
    assert block(client, other, listing["id"], 1, 2).status_code == 404
    assert client.get(f"{API}/host/listings/{listing['id']}/availability",
                      headers=other["headers"]).status_code == 404
    renter = make_user(client, sms, "+998905555555")
    assert block(client, renter, listing["id"], 1, 2).status_code == 403


def test_calendar_window_limit(client, listing):
    assert calendar(client, listing["id"], from_date=day(0), to_date=day(200)).status_code == 400
    assert calendar(client, listing["id"], from_date=day(10), to_date=day(5)).status_code == 400


# ------------------------------------------------------------- DB darajasidagi kafolat

def test_database_rejects_double_booked_day(client, host, listing):
    """Service'ni chetlab o'tib yozilsa ham, PRIMARY KEY bir kunni ikki marta band qilishga yo'l qo'ymaydi."""
    block(client, host, listing["id"], 5, 5)
    # Boshqa blok (masalan, bron) o'sha kunni egallamoqchi.
    other_block = uuid.uuid4()
    sql("INSERT INTO availability_blocks (id, listing_id, kind, start_date, end_date) "
        "VALUES (%s, %s, 'BOOKING', %s, %s)", other_block, listing["id"], day(5), day(5))
    with pytest.raises(psycopg.errors.UniqueViolation):
        sql("INSERT INTO listing_busy_days (listing_id, day, block_id) VALUES (%s, %s, %s)",
            listing["id"], day(5), other_block)


def test_concurrent_requests_only_one_wins(client, host, listing):
    """Ikki so'rov BIR VAQTDA bir xil kunlarni band qilmoqchi: aynan bittasi muvaffaqiyatli bo'lishi shart.

    Bu "avval tekshir, keyin yoz" usuli yengiladigan holat: ikkalasi ham "bo'sh" deb ko'rardi.
    PRIMARY KEY esa ikkinchi tranzaksiyani birinchisi tugaguncha kutdiradi va keyin rad etadi.
    """
    listing_id = uuid.UUID(listing["id"])
    start = today() + timedelta(days=10)

    async def attempt(offset: int):
        async with SessionLocal() as session:
            service = AvailabilityService(session)
            await service.occupy(listing_id, start + timedelta(days=offset), start + timedelta(days=offset + 3),
                                 BlockKind.HOST_BLOCK)
            await asyncio.sleep(0.3)  # tranzaksiyani ochiq ushlab turamiz — ikkinchisi shu paytda yozmoqchi
            await session.commit()

    async def race():
        return await asyncio.gather(attempt(0), attempt(2), return_exceptions=True)

    results = asyncio.run(race())
    assert sum(r is None for r in results) == 1
    assert sum(isinstance(r, DatesUnavailable) for r in results) == 1
    assert sql("SELECT count(*) FROM listing_busy_days")[0][0] == 4


# ------------------------------------------------------------- katalog sana filtri

def catalog_ids(client, **params) -> list[str]:
    r = client.get(f"{API}/listings", params=params)
    assert r.status_code == 200, r.text
    return [x["id"] for x in r.json()["items"]]


def test_catalog_excludes_listings_busy_on_dates(client, host, listing):
    block(client, host, listing["id"], 5, 7)
    assert catalog_ids(client, start_date=day(6), end_date=day(9)) == []  # 6, 7 band
    assert catalog_ids(client, start_date=day(1), end_date=day(4)) == [listing["id"]]  # 4 gacha bo'sh
    assert catalog_ids(client, start_date=day(8), end_date=day(10)) == [listing["id"]]


def test_catalog_respects_min_and_max_rental_days(client, host, listing):
    client.patch(f"{API}/listings/{listing['id']}", json={"min_rental_days": 3, "max_rental_days": 5},
                 headers=host["headers"])
    assert catalog_ids(client, start_date=day(1), end_date=day(2)) == []  # 2 kun < 3
    assert catalog_ids(client, start_date=day(1), end_date=day(3)) == [listing["id"]]  # 3 kun
    assert catalog_ids(client, start_date=day(1), end_date=day(6)) == []  # 6 kun > 5


@pytest.mark.parametrize("params", [
    {"start_date": day(1)},  # bittasi yetishmaydi
    {"start_date": day(-1), "end_date": day(2)},  # o'tgan kun
    {"start_date": day(5), "end_date": day(2)},  # teskari
    {"start_date": day(1), "end_date": day(100)},  # 90 kundan uzun
])
def test_catalog_invalid_dates(client, listing, params):
    assert client.get(f"{API}/listings", params=params).status_code == 422
