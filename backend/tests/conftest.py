"""Test muhiti.

Testlar alohida `rentplay_test` bazasida ishlaydi (asosiy bazaga
tegmaydi). Sessiya boshida Alembic migratsiyalari qo'llanadi —
shunday qilib migratsiyalarning o'zi ham tekshiriladi. Har bir test
oldidan jadvallar tozalanadi: testlar bir-biriga bog'liq bo'lmasligi shart.
"""

import os
import tempfile

# Muhit o'zgaruvchilari app import qilinishidan OLDIN o'rnatilishi kerak:
# sozlamalar va DB engine import paytida yaratiladi.
# TEST_DATABASE_URL bilan boshqa manzil berish mumkin (masalan, CI'da).
TEST_DB_URL = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+asyncpg://postgres:postgres@localhost:5433/rentplay_test"
)
os.environ["APP_ENV"] = "test"
os.environ["DATABASE_URL"] = TEST_DB_URL
os.environ["JWT_SECRET"] = "test-secret-test-secret-test-secret-test-secret"
# Testlarda yuklangan rasmlar vaqtinchalik papkaga tushadi (loyiha papkasi ifloslanmaydi).
os.environ["MEDIA_ROOT"] = tempfile.mkdtemp(prefix="rentplay-media-")
os.environ["MEDIA_BASE_URL"] = "http://testserver/media"
os.environ["FILES_BASE_URL"] = "http://testserver/api/v1/files"
os.environ["PAYME_MERCHANT_ID"] = "test-merchant"
os.environ["PAYME_KEY"] = "test-payme-key"
# Dasturchining backend/.env faylidagi haqiqiy bot tokeni va Eskiz kirishi testlarga o'tmasin:
# testlar hech qachon tashqi servisga murojaat qilmaydi (FakeTelegram, FakeSms).
os.environ["TELEGRAM_BOT_TOKEN"] = ""
os.environ["TELEGRAM_BOT_USERNAME"] = ""
os.environ["SMS_PROVIDER"] = "console"
os.environ["REDIS_URL"] = ""

from pathlib import Path

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient

from app.core.sms import get_sms_sender
from app.main import app

SYNC_DSN = TEST_DB_URL.replace("postgresql+asyncpg://", "postgresql://")  # psycopg uchun
BACKEND_DIR = Path(__file__).resolve().parent.parent


class FakeSms:
    """SMS yubormaydi, faqat eslab qoladi: test kodni shu yerdan o'qiydi."""

    def __init__(self) -> None:
        self.sent: list[tuple[str, str]] = []

    async def send(self, phone: str, text: str) -> None:
        self.sent.append((phone, text))

    def last_code(self, phone: str) -> str:
        for sent_phone, text in reversed(self.sent):
            if sent_phone == phone:
                return text.split("kodi: ")[1][:6]
        raise AssertionError(f"{phone} raqamiga SMS yuborilmagan")


def sql(query: str, *params) -> list[tuple]:
    """Test ichida bazaga to'g'ridan-to'g'ri so'rov (masalan, vaqtni "orqaga surish")."""
    with psycopg.connect(SYNC_DSN, autocommit=True) as conn:
        cur = conn.execute(query, params)
        return cur.fetchall() if cur.description else []


@pytest.fixture(scope="session", autouse=True)
def migrated_db():
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")


@pytest.fixture(autouse=True)
def clean_tables():
    tables = [r[0] for r in sql(
        "SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> 'alembic_version'"
    )]
    if tables:
        sql(f"TRUNCATE {', '.join(tables)} CASCADE")


@pytest.fixture
def sms() -> FakeSms:
    fake = FakeSms()
    app.dependency_overrides[get_sms_sender] = lambda: fake
    yield fake
    app.dependency_overrides.pop(get_sms_sender, None)


@pytest.fixture
def client(sms) -> TestClient:
    with TestClient(app) as c:
        yield c


@pytest.fixture(autouse=True)
def _reset_rate_limits():
    """Xotiradagi rate limiter testlar orasida "eslab" qolmasin."""
    from app.core.ratelimit import _memory

    _memory.reset()
    yield
