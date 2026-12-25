"""OTP so'rovlari cheklovi: IP bo'yicha limit va kunlik SMS byudjeti (LAUNCH.md P0-3, TZ 7.4)."""

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.core.ratelimit import client_ip_key
from app.main import app
from tests.conftest import sql
from tests.helpers import API, error_code, make_user, send_otp
from tests.test_telegram import share_contact, tg  # noqa: F401 (tg — fixture)


def phone(i: int) -> str:
    return f"+9989011100{i:02d}"


@pytest.fixture
def settings(monkeypatch):
    def set_(**values):
        for name, value in values.items():
            monkeypatch.setattr(get_settings(), name, value)

    return set_


# ------------------------------------------------------------- IP bo'yicha limit

def test_one_ip_cannot_request_codes_for_many_phones(client, sms, settings):
    settings(otp_requests_per_ip=3)
    for i in range(3):
        assert send_otp(client, "REGISTER", phone(i)).status_code == 200
    r = send_otp(client, "REGISTER", phone(3))
    assert r.status_code == 429 and error_code(r) == "OTP_IP_LIMIT"
    assert len(sms.sent) == 3
    assert sql("SELECT count(*) FROM otp_codes") == [(3,)]


def test_phone_enumeration_is_limited_too(client, settings):
    """Kod yuborilmagan (404) so'rovlar ham sanaladi — raqamlar ro'yxatini tekshirib chiqib bo'lmaydi."""
    settings(otp_requests_per_ip=2)
    codes = [error_code(send_otp(client, "LOGIN", phone(i))) for i in range(3)]
    assert codes == ["USER_NOT_FOUND", "USER_NOT_FOUND", "OTP_IP_LIMIT"]


def test_other_ips_are_not_affected(client, sms, settings):
    settings(otp_requests_per_ip=1)
    assert send_otp(client, "REGISTER", phone(0)).status_code == 200
    assert error_code(send_otp(client, "REGISTER", phone(1))) == "OTP_IP_LIMIT"
    neighbour = TestClient(app, client=("203.0.113.7", 50000))
    assert send_otp(neighbour, "REGISTER", phone(1)).status_code == 200


def test_spoofed_forwarded_header_does_not_help(client, sms, settings):
    settings(otp_requests_per_ip=1)
    send_otp(client, "REGISTER", phone(0))
    r = client.post(f"{API}/auth/send-otp", json={"phone": phone(1), "purpose": "REGISTER"},
                    headers={"X-Forwarded-For": "198.51.100.9"})
    assert error_code(r) == "OTP_IP_LIMIT"


@pytest.mark.parametrize("ip, key", [
    ("203.0.113.7", "203.0.113.7"),
    ("::ffff:203.0.113.7", "203.0.113.7"),
    ("2001:db8:1:2:aaaa::1", "2001:db8:1:2::/64"),
    ("2001:db8:1:2:ffff:ffff::9", "2001:db8:1:2::/64"),  # shu mijozning boshqa manzili — kalit bir xil
    ("2001:db8:1:3::1", "2001:db8:1:3::/64"),
    ("testclient", "testclient"),
    (None, "unknown"),
])
def test_client_ip_key(ip, key):
    assert client_ip_key(ip) == key


# ------------------------------------------------------------- kunlik SMS byudjeti

def admin_alerts() -> list[tuple]:
    return sql("SELECT user_id::text, type FROM notifications WHERE type LIKE 'admin.%%' ORDER BY created_at, user_id")


def test_daily_sms_limit_stops_paid_sms_and_warns_admins_once(client, sms, settings):
    admin = make_user(client, sms, "+998902220001", roles=("ADMIN", "SUPER_ADMIN"))  # ikki rol — bitta xabar
    make_user(client, sms, "+998902220002", roles=("HOST",))
    blocked = make_user(client, sms, "+998902220003", roles=("ADMIN",))
    sql("UPDATE users SET status = 'BLOCKED' WHERE id = %s", blocked["id"])
    sms.sent.clear()

    settings(sms_provider="eskiz", sms_daily_limit=5)
    for i in range(3):
        assert send_otp(client, "REGISTER", phone(i)).json()["channel"] == "sms"
    assert admin_alerts() == []
    assert send_otp(client, "REGISTER", phone(3)).status_code == 200  # 4/5 = 80%
    assert admin_alerts() == [(admin["id"], "admin.sms_limit_near")]
    assert send_otp(client, "REGISTER", phone(4)).status_code == 200  # oxirgi ruxsat etilgani

    for i in (5, 6):
        r = send_otp(client, "REGISTER", phone(i))
        assert r.status_code == 503 and error_code(r) == "SMS_UNAVAILABLE"
    assert len(sms.sent) == 5
    assert admin_alerts() == [(admin["id"], "admin.sms_limit_near"), (admin["id"], "admin.sms_limit_reached")]


def test_when_sms_runs_out_the_bot_takes_over(client, sms, tg, settings):  # noqa: F811
    settings(sms_provider="eskiz", sms_daily_limit=1)
    assert send_otp(client, "REGISTER", phone(0)).json()["channel"] == "sms"
    r = send_otp(client, "REGISTER", phone(1)).json()
    assert r["channel"] == "telegram_link" and r["telegram_url"].startswith("https://t.me/")
    assert len(sms.sent) == 1
    share_contact(tg, phone(1))
    assert len(tg.codes()) == 1


def test_telegram_codes_do_not_spend_the_sms_budget(client, sms, tg, settings):  # noqa: F811
    settings(sms_provider="eskiz", sms_daily_limit=1)
    share_contact(tg, phone(0))
    assert send_otp(client, "REGISTER", phone(0)).json()["channel"] == "telegram"
    assert send_otp(client, "REGISTER", phone(1)).json()["channel"] == "sms"


def test_console_provider_has_no_budget(client, sms, settings):
    settings(sms_daily_limit=1)
    assert [send_otp(client, "REGISTER", phone(i)).status_code for i in range(3)] == [200, 200, 200]
