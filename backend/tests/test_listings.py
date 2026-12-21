"""E'lonlar: yaratish, ko'rinish qoidalari, holatlar, moderatsiya."""

import psycopg
import pytest

from app.cli import main as cli_main
from app.core.slug import slugify, unique_slug
from tests.conftest import sql
from tests.helpers import API, error_code, image_bytes, make_user

HOST_PHONE = "+998901111111"
OTHER_HOST_PHONE = "+998902222222"
ADMIN_PHONE = "+998903333333"
RENTER_PHONE = "+998904444444"


@pytest.fixture(autouse=True)
def seeded():
    cli_main(["seed-locations"])


@pytest.fixture
def host(client, sms):
    return make_user(client, sms, HOST_PHONE, roles=("HOST",), first_name="Ali", last_name="Valiyev")


@pytest.fixture
def admin(client, sms):
    return make_user(client, sms, ADMIN_PHONE, roles=("ADMIN",))


def city_id(slug: str) -> str:
    return str(sql("SELECT id FROM cities WHERE slug = %s", slug)[0][0])


def district_id(city_slug: str, slug: str) -> str:
    return str(sql(
        "SELECT d.id FROM districts d JOIN cities c ON c.id = d.city_id WHERE c.slug = %s AND d.slug = %s",
        city_slug, slug,
    )[0][0])


def any_district(city_slug: str) -> str:
    return str(sql(
        "SELECT d.id FROM districts d JOIN cities c ON c.id = d.city_id WHERE c.slug = %s LIMIT 1", city_slug
    )[0][0])


def payload(**overrides) -> dict:
    data = {
        "title": "PS5 Slim ideal holatda",
        "description": "Ikki joystick, 5 ta o'yin. Ehtiyotkorlik bilan ishlatilgan.",
        "console_model": "PS5_SLIM",
        "condition": "EXCELLENT",
        "controllers_count": 2,
        "games": ["FIFA 24", "fifa 24", "  GTA V  "],
        "daily_price": 150_000_00,
        "deposit_amount": 1_000_000_00,
        "city_id": city_id("toshkent"),
        "district_id": any_district("toshkent"),
        "pickup_address": "Chilonzor 9-kvartal, 12-uy",
    }
    data.update(overrides)
    return data


def create(client, user, **overrides) -> dict:
    r = client.post(f"{API}/listings", json=payload(**overrides), headers=user["headers"])
    assert r.status_code == 201, r.text
    return r.json()


def add_image(client, user, listing_id: str) -> dict:
    r = client.post(f"{API}/listings/{listing_id}/images", headers=user["headers"],
                    files={"file": ("photo.jpg", image_bytes(), "image/jpeg")})
    assert r.status_code == 201, r.text
    return r.json()


def create_ready(client, host, **overrides) -> dict:
    """Moderatsiyaga yuborishga tayyor e'lon (rasmi bilan)."""
    listing = create(client, host, **overrides)
    add_image(client, host, listing["id"])
    return listing


def publish(client, host, admin, **overrides) -> dict:
    listing = create_ready(client, host, **overrides)
    assert client.post(f"{API}/listings/{listing['id']}/submit", headers=host["headers"]).status_code == 200
    r = client.post(f"{API}/admin/listings/{listing['id']}/approve", headers=admin["headers"])
    assert r.status_code == 200, r.text
    return r.json()


# ------------------------------------------------------------- yaratish

def test_host_creates_draft(client, host):
    r = client.post(f"{API}/listings", json=payload(), headers=host["headers"])
    assert r.status_code == 201
    body = r.json()
    assert body["status"] == "DRAFT"
    assert body["slug"].startswith("ps5-slim-ideal-holatda-")
    assert body["games"] == ["FIFA 24", "GTA V"]  # takror va bo'sh joylar tozalandi
    assert body["pickup_address"] == "Chilonzor 9-kvartal, 12-uy"  # egasi ko'radi
    assert body["city"]["slug"] == "toshkent"


def test_renter_cannot_create(client, sms):
    renter = make_user(client, sms, RENTER_PHONE)
    r = client.post(f"{API}/listings", json=payload(), headers=renter["headers"])
    assert r.status_code == 403


def test_guest_cannot_create(client):
    assert client.post(f"{API}/listings", json=payload()).status_code == 401


def test_district_must_belong_to_city(client, host):
    r = client.post(f"{API}/listings", json=payload(city_id=city_id("samarqand")), headers=host["headers"])
    assert r.status_code == 404
    assert error_code(r) == "DISTRICT_NOT_IN_CITY"


@pytest.mark.parametrize("field,value", [
    ("daily_price", 150_000_37),  # so'mga bo'linmaydi (tiyin bilan)
    ("daily_price", 0),
    ("daily_price", -100_00),
    ("deposit_amount", -1_00),
    ("controllers_count", 9),
    ("manufacture_year", 2099),
    ("console_model", "XBOX"),
    ("title", "PS5"),  # juda qisqa
])
def test_invalid_fields_rejected(client, host, field, value):
    r = client.post(f"{API}/listings", json=payload(**{field: value}), headers=host["headers"])
    assert r.status_code == 422


def test_max_days_not_less_than_min(client, host):
    r = client.post(f"{API}/listings", json=payload(min_rental_days=5, max_rental_days=3),
                    headers=host["headers"])
    assert error_code(r) == "INVALID_RENTAL_DAYS"


def test_delivery_requires_price(client, host):
    r = client.post(f"{API}/listings", json=payload(delivery_available=True), headers=host["headers"])
    assert error_code(r) == "DELIVERY_PRICE_REQUIRED"
    r = client.post(f"{API}/listings", json=payload(delivery_available=True, delivery_price=0),
                    headers=host["headers"])
    assert r.status_code == 201  # bepul yetkazib berish — mumkin


def test_db_constraint_blocks_bad_price(client, host):
    """Service'ni chetlab o'tib bazaga yozilsa ham, CHECK constraint ushlaydi."""
    listing = create(client, host)
    with pytest.raises(psycopg.errors.CheckViolation):
        sql("UPDATE listings SET daily_price = -1 WHERE id = %s", listing["id"])


# ------------------------------------------------------------- ko'rinish

def test_draft_is_invisible_publicly(client, host):
    listing = create(client, host)
    assert client.get(f"{API}/listings/{listing['slug']}").status_code == 404
    assert client.get(f"{API}/listings").json()["total"] == 0


def test_active_listing_is_public_without_private_fields(client, host, admin):
    listing = publish(client, host, admin)
    r = client.get(f"{API}/listings/{listing['slug']}")  # token yo'q
    assert r.status_code == 200
    body = r.json()
    assert "pickup_address" not in body  # aniq manzil yashirin (TZ 6.4)
    assert "status" not in body and "rejection_reason" not in body
    assert "phone" not in body["owner"]
    assert body["owner"]["first_name"] == "Ali"
    assert body["published_at"] is not None
    assert client.get(f"{API}/listings").json()["total"] == 1


def test_public_list_filters_by_city(client, host, admin):
    publish(client, host, admin)
    assert client.get(f"{API}/listings", params={"city_id": city_id("toshkent")}).json()["total"] == 1
    assert client.get(f"{API}/listings", params={"city_id": city_id("samarqand")}).json()["total"] == 0


def test_blocked_owner_listings_hidden(client, host, admin):
    listing = publish(client, host, admin)
    sql("UPDATE users SET status = 'BLOCKED' WHERE id = %s", host["id"])
    assert client.get(f"{API}/listings/{listing['slug']}").status_code == 404
    assert client.get(f"{API}/listings").json()["total"] == 0


def test_temporary_block_expired_listings_visible_again(client, host, admin):
    listing = publish(client, host, admin)
    sql("UPDATE users SET status = 'BLOCKED', blocked_until = now() - interval '1 hour' WHERE id = %s",
        host["id"])
    assert client.get(f"{API}/listings/{listing['slug']}").status_code == 200
    assert client.get(f"{API}/listings").json()["total"] == 1


def test_other_host_cannot_see_or_edit(client, sms, host):
    listing = create(client, host)
    other = make_user(client, sms, OTHER_HOST_PHONE, roles=("HOST",))
    lid = listing["id"]
    # 404, 403 emas: begona e'lon bor-yo'qligi oshkor bo'lmaydi.
    assert client.get(f"{API}/host/listings/{lid}", headers=other["headers"]).status_code == 404
    assert client.patch(f"{API}/listings/{lid}", json={"title": "Buzilgan e'lon"},
                        headers=other["headers"]).status_code == 404
    assert client.delete(f"{API}/listings/{lid}", headers=other["headers"]).status_code == 404
    assert client.post(f"{API}/listings/{lid}/submit", headers=other["headers"]).status_code == 404
    assert client.get(f"{API}/host/listings", headers=other["headers"]).json()["total"] == 0


# ------------------------------------------------------------- moderatsiya

def test_submit_requires_complete_listing(client, host):
    listing = create(client, host, description="Qisqa", pickup_address=None)
    r = client.post(f"{API}/listings/{listing['id']}/submit", headers=host["headers"])
    assert r.status_code == 400
    assert error_code(r) == "LISTING_INCOMPLETE"
    assert "tavsif" in r.json()["error"]["message"]
    assert "manzil" in r.json()["error"]["message"]


def test_reject_then_fix_and_resubmit(client, host, admin):
    listing = create_ready(client, host)
    lid = listing["id"]
    client.post(f"{API}/listings/{lid}/submit", headers=host["headers"])

    # Sababsiz rad etib bo'lmaydi.
    assert client.post(f"{API}/admin/listings/{lid}/reject", json={"reason": ""},
                       headers=admin["headers"]).status_code == 422
    r = client.post(f"{API}/admin/listings/{lid}/reject", json={"reason": "Rasmlar konsolga mos emas"},
                    headers=admin["headers"])
    assert r.json()["status"] == "REJECTED"

    mine = client.get(f"{API}/host/listings/{lid}", headers=host["headers"]).json()
    assert mine["rejection_reason"] == "Rasmlar konsolga mos emas"

    assert client.patch(f"{API}/listings/{lid}", json={"description": "Yangi, batafsil va to'g'ri tavsif."},
                        headers=host["headers"]).status_code == 200
    r = client.post(f"{API}/listings/{lid}/submit", headers=host["headers"])
    assert r.json()["status"] == "PENDING_MODERATION"
    r = client.post(f"{API}/admin/listings/{lid}/approve", headers=admin["headers"])
    assert r.json()["status"] == "ACTIVE"
    assert r.json()["rejection_reason"] is None


def test_moderation_writes_audit_log(client, host, admin):
    listing = publish(client, host, admin)
    rows = sql("SELECT action, actor_id::text FROM audit_logs WHERE entity_id = %s", listing["id"])
    assert rows == [("listing.approve", admin["id"])]


def test_cannot_approve_non_pending(client, host, admin):
    listing = create(client, host)  # DRAFT
    r = client.post(f"{API}/admin/listings/{listing['id']}/approve", headers=admin["headers"])
    assert r.status_code == 409
    assert error_code(r) == "LISTING_STATUS_CONFLICT"


def test_cannot_edit_while_pending(client, host):
    listing = create_ready(client, host)
    client.post(f"{API}/listings/{listing['id']}/submit", headers=host["headers"])
    r = client.patch(f"{API}/listings/{listing['id']}", json={"daily_price": 200_000_00},
                     headers=host["headers"])
    assert r.status_code == 409


def test_non_admin_cannot_moderate(client, host):
    listing = create(client, host)
    assert client.get(f"{API}/admin/listings", headers=host["headers"]).status_code == 403
    assert client.post(f"{API}/admin/listings/{listing['id']}/approve",
                       headers=host["headers"]).status_code == 403


def test_admin_queue_oldest_first(client, host, admin):
    ids = []
    for title in ("Birinchi e'lon", "Ikkinchi e'lon"):
        listing = create_ready(client, host, title=title)
        client.post(f"{API}/listings/{listing['id']}/submit", headers=host["headers"])
        ids.append(listing["id"])
    create(client, host, title="Qoralama e'lon")  # navbatga kirmaydi
    r = client.get(f"{API}/admin/listings", params={"status": "PENDING_MODERATION"},
                   headers=admin["headers"])
    assert [x["id"] for x in r.json()["items"]] == ids
    assert r.json()["items"][0]["owner_id"] == host["id"]


# ------------------------------------------------------------- faol e'lonni tahrirlash

def test_price_change_keeps_listing_active(client, host, admin):
    listing = publish(client, host, admin)
    r = client.patch(f"{API}/listings/{listing['id']}", json={"daily_price": 120_000_00},
                     headers=host["headers"])
    assert r.json()["status"] == "ACTIVE"
    assert client.get(f"{API}/listings/{listing['slug']}").json()["daily_price"] == 120_000_00


def test_content_change_sends_back_to_moderation(client, host, admin):
    listing = publish(client, host, admin)
    r = client.patch(f"{API}/listings/{listing['id']}", json={"title": "Butunlay boshqa narsa"},
                     headers=host["headers"])
    assert r.json()["status"] == "PENDING_MODERATION"
    assert client.get(f"{API}/listings/{listing['slug']}").status_code == 404  # katalogdan chiqdi
    assert r.json()["slug"] == listing["slug"]  # URL o'zgarmaydi


def test_same_value_is_not_a_content_change(client, host, admin):
    listing = publish(client, host, admin)
    r = client.patch(f"{API}/listings/{listing['id']}", json={"title": listing["title"]},
                     headers=host["headers"])
    assert r.json()["status"] == "ACTIVE"


def test_changing_city_clears_old_district(client, host):
    listing = create(client, host)
    r = client.patch(f"{API}/listings/{listing['id']}", json={"city_id": city_id("samarqand")},
                     headers=host["headers"])
    assert r.status_code == 200
    assert r.json()["city"]["slug"] == "samarqand"
    assert r.json()["district"] is None


def test_null_for_required_field_rejected(client, host):
    listing = create(client, host)
    r = client.patch(f"{API}/listings/{listing['id']}", json={"title": None}, headers=host["headers"])
    assert r.status_code == 422
    # Ixtiyoriy maydonni null bilan tozalash mumkin.
    r = client.patch(f"{API}/listings/{listing['id']}", json={"district_id": None}, headers=host["headers"])
    assert r.status_code == 200 and r.json()["district"] is None


def test_games_replaced_as_whole_list(client, host):
    listing = create(client, host)
    r = client.patch(f"{API}/listings/{listing['id']}", json={"games": ["Tekken 8"]}, headers=host["headers"])
    assert r.json()["games"] == ["Tekken 8"]
    assert sql("SELECT count(*) FROM listing_games")[0][0] == 1  # eskilari o'chdi


# ------------------------------------------------------------- pauza / arxiv

def test_pause_and_resume(client, host, admin):
    listing = publish(client, host, admin)
    lid, slug = listing["id"], listing["slug"]
    assert client.post(f"{API}/listings/{lid}/pause", headers=host["headers"]).json()["status"] == "PAUSED"
    assert client.get(f"{API}/listings/{slug}").status_code == 404
    assert client.post(f"{API}/listings/{lid}/resume", headers=host["headers"]).json()["status"] == "ACTIVE"
    assert client.get(f"{API}/listings/{slug}").status_code == 200


def test_cannot_pause_draft(client, host):
    listing = create(client, host)
    r = client.post(f"{API}/listings/{listing['id']}/pause", headers=host["headers"])
    assert r.status_code == 409


def test_archive_is_soft_delete(client, host, admin):
    listing = publish(client, host, admin)
    lid = listing["id"]
    assert client.delete(f"{API}/listings/{lid}", headers=host["headers"]).status_code == 204
    assert client.get(f"{API}/listings/{listing['slug']}").status_code == 404
    assert client.get(f"{API}/host/listings", headers=host["headers"]).json()["total"] == 0
    archived = client.get(f"{API}/host/listings", params={"status": "ARCHIVED"}, headers=host["headers"])
    assert archived.json()["total"] == 1
    assert sql("SELECT count(*) FROM listings")[0][0] == 1  # qator joyida
    # Arxivlanganni tahrirlab ham, qayta o'chirib ham bo'lmaydi.
    assert client.patch(f"{API}/listings/{lid}", json={"daily_price": 100_000_00},
                        headers=host["headers"]).status_code == 409
    assert client.delete(f"{API}/listings/{lid}", headers=host["headers"]).status_code == 409
    assert sql("SELECT action FROM audit_logs WHERE entity_id = %s AND action = 'listing.archive'", lid)


# ------------------------------------------------------------- slug

def test_slugify_handles_cyrillic_and_symbols():
    assert slugify("Сдаю PS5 Про!!") == "sdayu-ps5-pro"
    assert slugify("Qo'qon — PS4") == "qo-qon-ps4"
    assert unique_slug("!!!") != unique_slug("!!!")  # sarlavhadan hech narsa qolmasa ham unikal
