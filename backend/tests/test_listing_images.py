"""E'lon rasmlari: format, xavfsizlik (EXIF, bomba), chegaralar, tartib, moderatsiya."""

import asyncio
import io
from pathlib import Path

import pytest
from PIL import Image

from app.core.config import get_settings
from app.core.storage import LocalStorage
from app.modules.listings.service import ListingService
from tests.conftest import sql
from tests.helpers import API, error_code, image_bytes, make_user
from tests.test_listings import ADMIN_PHONE, HOST_PHONE, OTHER_HOST_PHONE, create, publish, seeded  # noqa: F401

MEDIA = Path(get_settings().media_root)


@pytest.fixture
def host(client, sms):
    return make_user(client, sms, HOST_PHONE, roles=("HOST",))


@pytest.fixture
def admin(client, sms):
    return make_user(client, sms, ADMIN_PHONE, roles=("ADMIN",))


def upload(client, user, listing_id, data: bytes, filename="photo.jpg", content_type="image/jpeg"):
    return client.post(f"{API}/listings/{listing_id}/images", headers=user["headers"],
                       files={"file": (filename, data, content_type)})


def stored_file(image: dict) -> Path:
    return MEDIA / image["url"].removeprefix("http://testserver/media/")


def fetch_image(client, image: dict) -> Image.Image:
    r = client.get(image["url"].removeprefix("http://testserver"))
    assert r.status_code == 200
    return Image.open(io.BytesIO(r.content))


# ------------------------------------------------------------- yuklash va qayta ishlash

@pytest.mark.parametrize("fmt", ["JPEG", "PNG", "WEBP"])
def test_upload_allowed_formats_stored_as_webp(client, host, fmt):
    listing = create(client, host)
    r = upload(client, host, listing["id"], image_bytes(fmt))
    assert r.status_code == 201, r.text
    image = r.json()["images"][0]
    assert (image["width"], image["height"]) == (800, 600)
    assert image["url"].endswith(".webp")
    img = fetch_image(client, image)  # /media orqali berilyapti
    assert img.format == "WEBP"


def test_exif_gps_is_stripped(client, host):
    """Telefon rasmidagi GPS — host uyining aniq joyi. U saqlanmasligi shart."""
    exif = Image.Exif()
    exif[0x010F] = "Apple"  # Make
    exif[0x8825] = {1: "N", 2: (41.0, 17.0, 0.0), 3: "E", 4: (69.0, 13.0, 0.0)}  # GPSInfo
    raw = image_bytes("JPEG", exif=exif)
    assert Image.open(io.BytesIO(raw)).getexif()  # asl faylda EXIF bor

    listing = create(client, host)
    image = upload(client, host, listing["id"], raw).json()["images"][0]
    assert not fetch_image(client, image).getexif()  # saqlanganida yo'q


def test_exif_orientation_applied_before_strip(client, host):
    """Telefon "yon" saqlagan rasm EXIF o'chgandan keyin ham to'g'ri turishi kerak."""
    exif = Image.Exif()
    exif[0x0112] = 6  # Orientation: 90° burish kerak
    listing = create(client, host)
    image = upload(client, host, listing["id"], image_bytes("JPEG", size=(400, 200), exif=exif)).json()["images"][0]
    assert (image["width"], image["height"]) == (200, 400)


def test_large_image_is_downscaled(client, host):
    listing = create(client, host)
    image = upload(client, host, listing["id"], image_bytes("PNG", size=(4000, 3000))).json()["images"][0]
    assert (image["width"], image["height"]) == (2000, 1500)  # nisbat saqlangan


@pytest.mark.parametrize("data,filename,content_type", [
    (b"<?php system($_GET['c']); ?>", "photo.jpg", "image/jpeg"),  # nomi va tipi yolg'on
    (image_bytes("GIF"), "anim.gif", "image/gif"),  # ruxsat etilmagan format
    (image_bytes("JPEG")[:200], "broken.jpg", "image/jpeg"),  # buzilgan fayl
])
def test_non_images_rejected(client, host, data, filename, content_type):
    listing = create(client, host)
    r = upload(client, host, listing["id"], data, filename, content_type)
    assert r.status_code == 400
    assert error_code(r) == "INVALID_IMAGE"
    assert sql("SELECT count(*) FROM listing_images")[0][0] == 0


def test_empty_file_rejected(client, host):
    listing = create(client, host)
    assert error_code(upload(client, host, listing["id"], b"")) == "INVALID_IMAGE"


def test_decompression_bomb_rejected(client, host):
    """Fayl kichik (bir xil rangli piksellar yaxshi siqiladi), lekin ochilganda 48 mln piksel."""
    out = io.BytesIO()
    Image.new("1", (8000, 6000)).save(out, "PNG")
    assert len(out.getvalue()) < 100_000
    listing = create(client, host)
    r = upload(client, host, listing["id"], out.getvalue(), "bomb.png", "image/png")
    assert error_code(r) == "INVALID_IMAGE"


def test_file_size_limit(client, host, monkeypatch):
    monkeypatch.setattr(get_settings(), "listing_image_max_mb", 0)  # 0 MB: har qanday fayl katta
    listing = create(client, host)
    r = upload(client, host, listing["id"], image_bytes())
    assert r.status_code == 413
    assert error_code(r) == "IMAGE_TOO_LARGE"


def test_max_images_limit(client, host, monkeypatch):
    monkeypatch.setattr(get_settings(), "listing_max_images", 2)
    listing = create(client, host)
    for _ in range(2):
        assert upload(client, host, listing["id"], image_bytes()).status_code == 201
    r = upload(client, host, listing["id"], image_bytes())
    assert r.status_code == 409
    assert error_code(r) == "TOO_MANY_IMAGES"


# ------------------------------------------------------------- huquqlar

def test_other_host_cannot_upload(client, sms, host):
    listing = create(client, host)
    other = make_user(client, sms, OTHER_HOST_PHONE, roles=("HOST",))
    assert upload(client, other, listing["id"], image_bytes()).status_code == 404


def test_cannot_upload_to_archived(client, host):
    listing = create(client, host)
    client.delete(f"{API}/listings/{listing['id']}", headers=host["headers"])
    assert upload(client, host, listing["id"], image_bytes()).status_code == 409


# ------------------------------------------------------------- moderatsiya bilan bog'liqlik

def test_submit_requires_image(client, host):
    listing = create(client, host)
    r = client.post(f"{API}/listings/{listing['id']}/submit", headers=host["headers"])
    assert error_code(r) == "LISTING_INCOMPLETE"
    assert "rasm" in r.json()["error"]["message"]


def test_new_image_on_active_listing_goes_to_moderation(client, host, admin):
    listing = publish(client, host, admin)
    r = upload(client, host, listing["id"], image_bytes())
    assert r.json()["status"] == "PENDING_MODERATION"
    assert client.get(f"{API}/listings/{listing['slug']}").status_code == 404


def test_public_listing_shows_images(client, host, admin):
    listing = publish(client, host, admin)
    body = client.get(f"{API}/listings/{listing['slug']}").json()
    assert len(body["images"]) == 1
    assert set(body["images"][0]) == {"id", "url", "width", "height"}  # storage_key ichki


# ------------------------------------------------------------- o'chirish va tartib

def test_delete_image_removes_file(client, host):
    listing = create(client, host)
    image = upload(client, host, listing["id"], image_bytes()).json()["images"][0]
    path = stored_file(image)
    assert path.exists()
    r = client.delete(f"{API}/listings/{listing['id']}/images/{image['id']}", headers=host["headers"])
    assert r.status_code == 200 and r.json()["images"] == []
    assert not path.exists()


def test_cannot_delete_last_image_of_active_listing(client, host, admin):
    listing = publish(client, host, admin)
    image = listing["images"][0]
    r = client.delete(f"{API}/listings/{listing['id']}/images/{image['id']}", headers=host["headers"])
    assert r.status_code == 409
    assert error_code(r) == "LAST_IMAGE"


def test_delete_unknown_image(client, host):
    listing = create(client, host)
    other = create(client, host)
    image = upload(client, host, other["id"], image_bytes()).json()["images"][0]
    # Boshqa e'lonning rasmi bu e'lon orqali o'chirilmaydi.
    r = client.delete(f"{API}/listings/{listing['id']}/images/{image['id']}", headers=host["headers"])
    assert r.status_code == 404
    assert error_code(r) == "IMAGE_NOT_FOUND"


def test_reorder_sets_main_image(client, host):
    listing = create(client, host)
    for color in [(255, 0, 0), (0, 255, 0), (0, 0, 255)]:
        r = upload(client, host, listing["id"], image_bytes(color=color))
    ids = [i["id"] for i in r.json()["images"]]
    new_order = [ids[2], ids[0], ids[1]]
    r = client.put(f"{API}/listings/{listing['id']}/images/order", json={"image_ids": new_order},
                   headers=host["headers"])
    assert [i["id"] for i in r.json()["images"]] == new_order

    # O'rtadagisini o'chirsak, tartib "teshiksiz" qoladi.
    client.delete(f"{API}/listings/{listing['id']}/images/{ids[0]}", headers=host["headers"])
    assert [r[0] for r in sql("SELECT sort_order FROM listing_images ORDER BY sort_order")] == [0, 1]


@pytest.mark.parametrize("make_order", [
    lambda ids: ids[:2],  # bittasi tushib qolgan
    lambda ids: [ids[0], ids[0], ids[1]],  # takror
    lambda ids: ids[:2] + ["00000000-0000-0000-0000-000000000000"],  # begona ID
])
def test_reorder_requires_exact_set(client, host, make_order):
    listing = create(client, host)
    for _ in range(3):
        r = upload(client, host, listing["id"], image_bytes())
    ids = [i["id"] for i in r.json()["images"]]
    r = client.put(f"{API}/listings/{listing['id']}/images/order", json={"image_ids": make_order(ids)},
                   headers=host["headers"])
    assert error_code(r) == "INVALID_IMAGE_ORDER"


# ------------------------------------------------------------- storage

def test_db_failure_cleans_up_saved_file(client, host, monkeypatch):
    """Fayl saqlandi, lekin baza yiqildi → fayl ham o'chirilishi kerak (yetim fayl qolmasin)."""
    listing = create(client, host)
    before = set(MEDIA.rglob("*.webp"))

    def boom(self, listing):
        raise RuntimeError("DB xatosi simulyatsiyasi")

    monkeypatch.setattr(ListingService, "_back_to_moderation", boom)
    with pytest.raises(RuntimeError):
        upload(client, host, listing["id"], image_bytes())
    assert set(MEDIA.rglob("*.webp")) == before
    assert sql("SELECT count(*) FROM listing_images")[0][0] == 0


def test_local_storage_blocks_path_traversal(tmp_path):
    storage = LocalStorage(tmp_path / "media", "http://x")
    with pytest.raises(ValueError):
        asyncio.run(storage.save("../../etc/evil", b"x", "text/plain"))
    assert not (tmp_path / "etc").exists()
