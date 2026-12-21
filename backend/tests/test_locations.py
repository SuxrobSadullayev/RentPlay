"""Joylashuvlar: ro'yxatlar, ierarxiya, yashirin qatorlar, seed."""

import asyncio
import uuid

import pytest

from app.cli import main as cli_main
from app.core.database import SessionLocal
from app.modules.locations.data import REGIONS
from app.modules.locations.service import seed_locations
from tests.conftest import sql
from tests.helpers import API, error_code


@pytest.fixture
def seeded():
    # Har test oldidan jadvallar tozalanadi, shuning uchun seed shu yerda.
    cli_main(["seed-locations"])


def region_id(slug: str) -> str:
    return str(sql("SELECT id FROM regions WHERE slug = %s", slug)[0][0])


def city_id(slug: str) -> str:
    return str(sql("SELECT id FROM cities WHERE slug = %s", slug)[0][0])


# ------------------------------------------------------------- ro'yxatlar

def test_regions_list_is_public_and_ordered(client, seeded):
    r = client.get(f"{API}/locations/regions")  # token yo'q — Guest ham ko'radi
    assert r.status_code == 200
    slugs = [x["slug"] for x in r.json()]
    assert len(slugs) == 14
    assert slugs[0] == "toshkent-shahri"  # sort_order bo'yicha birinchi
    assert set(r.json()[0]) == {"id", "slug", "name_uz", "name_ru"}  # ichki maydonlar chiqmaydi
    assert "max-age" in r.headers["cache-control"]


def test_cities_filtered_by_region(client, seeded):
    r = client.get(f"{API}/locations/cities", params={"region_id": region_id("samarqand")})
    assert r.status_code == 200
    assert [c["slug"] for c in r.json()] == ["samarqand", "kattaqorgon", "urgut"]
    assert {c["region_id"] for c in r.json()} == {region_id("samarqand")}


def test_all_cities_without_filter(client, seeded):
    total = sum(len(cities) for *_, cities in REGIONS)
    assert len(client.get(f"{API}/locations/cities").json()) == total


def test_districts_of_tashkent(client, seeded):
    r = client.get(f"{API}/locations/districts", params={"city_id": city_id("toshkent")})
    assert r.status_code == 200
    names = [d["name_uz"] for d in r.json()]
    assert len(names) == 12
    assert "Chilonzor tumani" in names


def test_districts_require_city_id(client, seeded):
    assert client.get(f"{API}/locations/districts").status_code == 422


def test_unknown_parent_is_404(client, seeded):
    r = client.get(f"{API}/locations/cities", params={"region_id": str(uuid.uuid4())})
    assert r.status_code == 404
    assert error_code(r) == "LOCATION_NOT_FOUND"
    r = client.get(f"{API}/locations/districts", params={"city_id": str(uuid.uuid4())})
    assert error_code(r) == "LOCATION_NOT_FOUND"


# ------------------------------------------------------------- yashirin (is_active=false)

def test_inactive_region_hides_its_cities_and_districts(client, seeded):
    sql("UPDATE regions SET is_active = false WHERE slug = 'toshkent-shahri'")

    assert "toshkent-shahri" not in [x["slug"] for x in client.get(f"{API}/locations/regions").json()]
    # Shahar o'zi faol bo'lsa ham, viloyati yashirin — ko'rinmasligi kerak.
    assert "toshkent" not in [x["slug"] for x in client.get(f"{API}/locations/cities").json()]
    r = client.get(f"{API}/locations/districts", params={"city_id": city_id("toshkent")})
    assert error_code(r) == "LOCATION_NOT_FOUND"


def test_inactive_district_is_hidden(client, seeded):
    sql("UPDATE districts SET is_active = false WHERE slug = 'sergeli'")
    r = client.get(f"{API}/locations/districts", params={"city_id": city_id("toshkent")})
    assert "sergeli" not in [d["slug"] for d in r.json()]
    assert len(r.json()) == 11


# ------------------------------------------------------------- seed

def test_seed_is_idempotent_and_keeps_admin_changes(seeded):
    sql("UPDATE regions SET is_active = false, name_uz = 'Eski nom' WHERE slug = 'xorazm'")

    async def run():
        async with SessionLocal() as db:
            return await seed_locations(db)

    created = asyncio.run(run())

    assert created == {"regions": 0, "cities": 0, "districts": 0}  # dublikat yo'q
    assert sql("SELECT count(*) FROM regions")[0][0] == 14
    name, active = sql("SELECT name_uz, is_active FROM regions WHERE slug = 'xorazm'")[0]
    assert name == "Xorazm viloyati"  # nom data.py dan yangilandi
    assert active is False  # admin yashirgani saqlanib qoldi


def test_region_with_cities_cannot_be_deleted(seeded):
    import psycopg

    with pytest.raises(psycopg.errors.ForeignKeyViolation):
        sql("DELETE FROM regions WHERE slug = 'samarqand'")
