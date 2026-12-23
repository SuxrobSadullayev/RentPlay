"""Katalog (TZ 5): filtrlar, saralash, kartochka shakli."""

import pytest

from tests.conftest import sql
from tests.helpers import API, make_user
from tests.test_listings import (  # noqa: F401
    ADMIN_PHONE,
    HOST_PHONE,
    any_district,
    city_id,
    create_ready,
    publish,
    seeded,
)


def other_district(city_slug: str, not_id: str) -> str:
    return str(sql(
        "SELECT d.id FROM districts d JOIN cities c ON c.id = d.city_id WHERE c.slug = %s AND d.id <> %s LIMIT 1",
        city_slug, not_id,
    )[0][0])


@pytest.fixture
def listings(client, sms):
    """4 ta faol e'lon + 1 ta qoralama. Kalit — qisqa nom, qiymat — e'lon."""
    host = make_user(client, sms, HOST_PHONE, roles=("HOST",))
    admin = make_user(client, sms, ADMIN_PHONE, roles=("ADMIN",))
    tashkent = city_id("toshkent")
    d1 = any_district("toshkent")
    d2 = other_district("toshkent", d1)
    data = {
        "ps5": publish(client, host, admin, title="PS5 Slim, 2 joystick", console_model="PS5_SLIM",
                       daily_price=150_000_00, deposit_amount=1_000_000_00, controllers_count=2,
                       city_id=tashkent, district_id=d1),
        "ps5pro": publish(client, host, admin, title="PS5 Pro yangi", console_model="PS5_PRO", condition="NEW",
                          daily_price=300_000_00, deposit_amount=3_000_000_00, controllers_count=4,
                          delivery_available=True, delivery_price=30_000_00, city_id=tashkent, district_id=d2),
        "ps4": publish(client, host, admin, title="Arzon PS4 talabalar uchun", console_model="PS4", condition="GOOD",
                       daily_price=60_000_00, deposit_amount=0, controllers_count=1,
                       city_id=tashkent, district_id=d1),
        "samarqand": publish(client, host, admin, title="Samarqandda PS4 Pro", console_model="PS4_PRO",
                             daily_price=80_000_00, controllers_count=1,
                             city_id=city_id("samarqand"), district_id=None,
                             pickup_available=False, pickup_address=None,
                             delivery_available=True, delivery_price=0),
    }
    create_ready(client, host, title="Qoralama PS5")  # DRAFT — katalogda bo'lmasligi kerak
    # Tasdiqlash vaqtlari deyarli bir xil — "eng yangi" tartibini aniq qilib qo'yamiz.
    for days_ago, key in enumerate(["samarqand", "ps4", "ps5pro", "ps5"]):
        sql("UPDATE listings SET published_at = now() - make_interval(days => %s) WHERE id = %s",
            days_ago, data[key]["id"])
    return data


def search(client, **params) -> list[str]:
    r = client.get(f"{API}/listings", params=params)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["total"] == len(body["items"]) or "limit" in params
    return [item["title"] for item in body["items"]]


def titles(listings, *keys) -> list[str]:
    return [listings[k]["title"] for k in keys]


# ------------------------------------------------------------- kartochka

def test_card_has_only_catalog_fields(client, listings):
    card = client.get(f"{API}/listings").json()["items"][0]
    assert set(card) == {
        "id", "slug", "title", "console_model", "condition", "main_image", "city", "district",
        "daily_price", "deposit_amount", "delivery_available", "pickup_available", "published_at",
        "rating_avg", "rating_count",
    }
    assert card["main_image"]["url"].endswith(".webp")


# ------------------------------------------------------------- saralash

def test_default_sort_newest_first_and_drafts_excluded(client, listings):
    assert search(client) == titles(listings, "samarqand", "ps4", "ps5pro", "ps5")


def test_sort_by_price(client, listings):
    assert search(client, sort="price_asc") == titles(listings, "ps4", "samarqand", "ps5", "ps5pro")
    assert search(client, sort="price_desc") == titles(listings, "ps5pro", "ps5", "samarqand", "ps4")


def test_pagination_keeps_order(client, listings):
    first = client.get(f"{API}/listings", params={"sort": "price_asc", "limit": 2}).json()
    second = client.get(f"{API}/listings", params={"sort": "price_asc", "limit": 2, "offset": 2}).json()
    assert first["total"] == second["total"] == 4
    got = [x["title"] for x in first["items"] + second["items"]]
    assert got == titles(listings, "ps4", "samarqand", "ps5", "ps5pro")


# ------------------------------------------------------------- filtrlar

def test_filter_by_city_and_district(client, listings):
    assert sorted(search(client, city_id=city_id("samarqand"))) == titles(listings, "samarqand")
    d1 = listings["ps5"]["district"]["id"]
    assert sorted(search(client, district_id=d1)) == sorted(titles(listings, "ps5", "ps4"))


def test_filter_by_several_models(client, listings):
    found = search(client, console_model=["PS5_SLIM", "PS5_PRO"])  # ?console_model=..&console_model=..
    assert sorted(found) == sorted(titles(listings, "ps5", "ps5pro"))


def test_filter_by_condition(client, listings):
    assert search(client, condition="NEW") == titles(listings, "ps5pro")


def test_filter_by_price_range(client, listings):
    found = search(client, min_price=70_000_00, max_price=150_000_00)
    assert sorted(found) == sorted(titles(listings, "ps5", "samarqand"))


def test_invalid_price_range(client, listings):
    r = client.get(f"{API}/listings", params={"min_price": 200_000_00, "max_price": 100_000_00})
    assert r.status_code == 422


def test_filter_by_delivery_and_pickup(client, listings):
    assert sorted(search(client, delivery="true")) == sorted(titles(listings, "ps5pro", "samarqand"))
    assert search(client, pickup="false") == titles(listings, "samarqand")


def test_filter_by_deposit_and_controllers(client, listings):
    assert sorted(search(client, max_deposit=1_000_000_00)) == sorted(titles(listings, "ps5", "ps4", "samarqand"))
    assert sorted(search(client, min_controllers=2)) == sorted(titles(listings, "ps5", "ps5pro"))


def test_filters_combine_with_and(client, listings):
    found = search(client, city_id=city_id("toshkent"), console_model=["PS4", "PS5_SLIM"], max_price=100_000_00)
    assert found == titles(listings, "ps4")


def test_text_search_case_insensitive(client, listings):
    assert search(client, q="talabalar") == titles(listings, "ps4")
    assert search(client, q="SAMARQAND") == titles(listings, "samarqand")


def test_like_wildcards_are_literal(client, listings):
    """`%` qidiruvda oddiy belgi: u "hamma narsa" ma'nosida ishlamasligi kerak."""
    assert search(client, q="%%") == []
    assert search(client, q="__") == []


def test_empty_result(client, listings):
    r = client.get(f"{API}/listings", params={"city_id": city_id("urgut")})
    assert r.status_code == 200
    assert r.json() == {"items": [], "total": 0, "limit": 20, "offset": 0}



# ------------------------------------------------------------- model bo'yicha xulosa (bosh sahifa reklamasi)

def test_model_summary_counts_cheapest_and_hides_non_public(client, sms, listings):
    admin2 = make_user(client, sms, "+998901234572", roles=("ADMIN",))
    host2 = make_user(client, sms, "+998901234571", roles=("HOST",))
    blocked = make_user(client, sms, "+998901234573", roles=("HOST",))
    tashkent, district = city_id("toshkent"), any_district("toshkent")
    place = {"city_id": tashkent, "district_id": district}
    # Ikkinchi PS5 Slim — arzonroq: soni 2, eng arzon narx shu.
    publish(client, host2, admin2, title="Arzon PS5 Slim", console_model="PS5_SLIM", daily_price=120_000_00, **place)
    # To'xtatilgan e'lon va bloklangan egasining e'loni katalogda yo'q — xulosada ham bo'lmasin.
    paused = publish(client, host2, admin2, title="PS5 Pro arzon", console_model="PS5_PRO", daily_price=100_000_00, **place)
    assert client.post(f"{API}/listings/{paused['id']}/pause", headers=host2["headers"]).status_code == 200
    publish(client, blocked, admin2, title="Bloklangan PS5", console_model="PS5", daily_price=50_000_00, **place)
    sql("UPDATE users SET status = 'BLOCKED' WHERE id = %s", blocked["id"])

    r = client.get(f"{API}/listings/models")
    assert r.status_code == 200, r.text
    # Tartib — modellar e'lon qilingan tartibda (PS4 → PS5 Pro), e'lonsiz modellar yo'q.
    assert r.json() == [
        {"console_model": "PS4", "listings_count": 1, "min_daily_price": 60_000_00},
        {"console_model": "PS4_PRO", "listings_count": 1, "min_daily_price": 80_000_00},
        {"console_model": "PS5_SLIM", "listings_count": 2, "min_daily_price": 120_000_00},
        {"console_model": "PS5_PRO", "listings_count": 1, "min_daily_price": 300_000_00},
    ]


def test_model_summary_empty_and_not_a_slug(client):
    """E'lon yo'q — bo'sh ro'yxat (404 emas: "models" so'zi slug deb tushunilmaydi)."""
    r = client.get(f"{API}/listings/models")
    assert r.status_code == 200
    assert r.json() == []
