"""Telegram bot (TZ 15): raqamni ulash, tasdiqlash kodlari va xabarnomalar navbati."""

import asyncio
import re

import pytest

from app.core.config import get_settings
from app.core.database import SessionLocal
from app.main import app
from app.modules.telegram.client import TelegramError, get_telegram
from app.modules.telegram.service import TelegramService
from tests.conftest import sql
from tests.helpers import API, PHONE, error_code, make_user, send_otp

CHAT = 777000111
OTHER_CHAT = 777000222


class FakeTelegram:
    """Telegram'ga hech narsa yubormaydi — yuborilganlarni eslab qoladi. `fail` — keyingi yuborishlar shu xato bilan."""

    username = "rentplay_test_bot"

    def __init__(self) -> None:
        self.sent: list[tuple[int, str, dict | None]] = []
        self.fail: TelegramError | None = None

    async def send_message(self, chat_id: int, text: str, reply_markup: dict | None = None) -> None:
        if self.fail:
            raise self.fail
        self.sent.append((chat_id, text, reply_markup))

    async def get_updates(self, offset: int | None, timeout: int) -> list[dict]:
        return []

    async def delete_webhook(self) -> None:
        return None

    def codes(self, chat_id: int = CHAT) -> list[str]:
        return [m.group(1) for c, text, _ in self.sent if c == chat_id and (m := re.search(r"<code>(\d{6})</code>", text))]


@pytest.fixture
def tg() -> FakeTelegram:
    fake = FakeTelegram()
    app.dependency_overrides[get_telegram] = lambda: fake
    yield fake
    app.dependency_overrides.pop(get_telegram, None)


def bot(tg: FakeTelegram, update: dict) -> None:
    async def run():
        async with SessionLocal() as db:
            await TelegramService(db, get_settings(), tg).handle_update(update)

    asyncio.run(run())


def outbox(tg: FakeTelegram) -> int:
    async def run():
        async with SessionLocal() as db:
            return await TelegramService(db, get_settings(), tg).send_pending_notifications()

    return asyncio.run(run())


def message(chat_id: int = CHAT, chat_type: str = "private", **fields) -> dict:
    return {"update_id": 1, "message": {"message_id": 1, "chat": {"id": chat_id, "type": chat_type},
                                        "from": {"id": chat_id}, **fields}}


def share_contact(tg: FakeTelegram, phone: str = PHONE, chat_id: int = CHAT, user_id: int | None = None) -> None:
    # Telegram raqamni "+"siz yuboradi.
    contact = {"phone_number": phone.removeprefix("+"), "user_id": chat_id if user_id is None else user_id}
    bot(tg, message(chat_id, contact=contact))


def links() -> list[tuple[str, int]]:
    return sql("SELECT phone, chat_id FROM telegram_links ORDER BY phone")


def register_with(client, code: str, phone: str = PHONE):
    return client.post(f"{API}/auth/register", json={
        "first_name": "Aziz", "last_name": "Rahimov", "phone": phone, "code": code, "accept_terms": True})


# ------------------------------------------------------------------ bot: /start va kontakt

def test_start_offers_contact_button(tg):
    bot(tg, message(text="/start"))
    chat_id, _, markup = tg.sent[-1]
    assert chat_id == CHAT
    assert markup["keyboard"][0][0]["request_contact"] is True


def test_group_messages_are_ignored(tg):
    bot(tg, message(chat_type="group", text="/start"))
    share_contact(tg)  # shaxsiy chatda — ishlaydi
    bot(tg, message(chat_type="supergroup", contact={"phone_number": "998901112233", "user_id": CHAT}))
    assert links() == [(PHONE, CHAT)]
    assert all(c == CHAT for c, _, _ in tg.sent)


def test_only_own_contact_links_the_phone(tg):
    # Forward qilingan (birovning) kontakti: user_id yuboruvchiniki emas.
    share_contact(tg, user_id=123456)
    assert links() == []
    assert "o'zingizning" in tg.sent[-1][1]

    share_contact(tg)
    assert links() == [(PHONE, CHAT)]


def test_foreign_phone_numbers_are_refused(tg):
    share_contact(tg, phone="+79161234567")
    assert links() == []


def test_relinking_moves_the_phone_and_the_chat(tg):
    share_contact(tg, chat_id=CHAT)
    share_contact(tg, chat_id=OTHER_CHAT)  # raqam yangi Telegram akkauntga o'tdi
    assert links() == [(PHONE, OTHER_CHAT)]
    share_contact(tg, phone="+998935554433", chat_id=OTHER_CHAT)  # shu Telegram boshqa raqam yubordi
    assert links() == [("+998935554433", OTHER_CHAT)]


# ------------------------------------------------------------------ tasdiqlash kodlari

def test_unlinked_phone_gets_the_code_after_sharing_contact(client, sms, tg):
    r = send_otp(client, "REGISTER")
    assert r.status_code == 200
    assert r.json()["channel"] == "telegram_link"
    assert r.json()["telegram_url"] == "https://t.me/rentplay_test_bot"
    first_code = sms.last_code(PHONE)  # test/development'da kod terminalga ham chiqadi

    share_contact(tg)
    assert len(tg.codes()) == 1
    new_code = tg.codes()[0]
    # Bazada faqat hash — bot YANGI kod yaratdi, eskisi bekor bo'ldi.
    assert error_code(register_with(client, first_code)) == "OTP_INVALID"
    assert register_with(client, new_code).status_code == 201


def test_linked_phone_gets_the_code_in_telegram_not_by_sms(client, sms, tg):
    share_contact(tg)
    before = len(sms.sent)
    r = send_otp(client, "REGISTER")
    assert r.json()["channel"] == "telegram"
    assert len(sms.sent) == before  # SMS ketmadi
    assert register_with(client, tg.codes()[-1]).status_code == 201


def test_without_bot_codes_go_by_sms(client, sms):
    r = send_otp(client, "REGISTER")
    assert r.json() == {**r.json(), "channel": "sms", "telegram_url": None}
    assert sms.last_code(PHONE)


def test_blocked_bot_is_forgotten_and_the_user_is_sent_to_the_bot(client, sms, tg):
    share_contact(tg)
    tg.fail = TelegramError(403, "Forbidden: bot was blocked by the user")
    r = send_otp(client, "REGISTER")
    assert r.json()["channel"] == "telegram_link"
    assert links() == []


def test_telegram_outage_is_503_not_a_silent_success(client, sms, tg):
    share_contact(tg)
    tg.fail = TelegramError(None, "ConnectError")
    r = send_otp(client, "REGISTER")
    assert r.status_code == 503
    assert error_code(r) == "OTP_UNAVAILABLE"


# ------------------------------------------------------------------ xabarnomalar navbati

def notify(user_id: str, title: str) -> None:
    sql("INSERT INTO notifications (id, user_id, type, title, body) VALUES (gen_random_uuid(), %s, 'test', %s, %s)",
        user_id, title, "Matn <b>teg emas</b>")


def pending() -> list[tuple[str]]:
    return sql("SELECT title FROM notifications WHERE telegram_sent_at IS NULL ORDER BY created_at")


def test_notifications_after_linking_are_sent_once(client, sms, tg):
    user = make_user(client, sms, PHONE)
    notify(user["id"], "Ulanishdan oldin")
    share_contact(tg)
    tg.sent.clear()
    notify(user["id"], "Yangi bron so'rovi")

    assert outbox(tg) == 1
    assert outbox(tg) == 0  # ikkinchi marta yuborilmaydi
    chat_id, text, _ = tg.sent[0]
    assert chat_id == CHAT
    assert text.startswith("<b>Yangi bron so&#x27;rovi</b>")
    assert "&lt;b&gt;teg emas&lt;/b&gt;" in text  # foydalanuvchi matni HTML sifatida talqin qilinmaydi
    assert "/uz/notifications" in text
    assert [t for (_, t, _) in tg.sent if "Ulanishdan oldin" in t] == []


def test_failed_notification_is_retried(client, sms, tg):
    user = make_user(client, sms, PHONE)
    share_contact(tg)
    notify(user["id"], "Bron tasdiqlandi")
    tg.fail = TelegramError(502, "Bad Gateway")
    assert outbox(tg) == 0
    assert pending() == [("Bron tasdiqlandi",)]
    tg.fail = None
    assert outbox(tg) == 1
    assert pending() == []


def test_blocking_the_bot_stops_notifications(client, sms, tg):
    user = make_user(client, sms, PHONE)
    share_contact(tg)
    notify(user["id"], "Birinchi")
    tg.fail = TelegramError(403, "Forbidden: bot was blocked by the user")
    assert outbox(tg) == 0
    assert links() == []
    tg.fail = None
    notify(user["id"], "Ikkinchi")
    assert outbox(tg) == 0


def test_unlinked_users_get_nothing(client, sms, tg):
    user = make_user(client, sms, PHONE)
    notify(user["id"], "Xabar")
    assert outbox(tg) == 0
    assert tg.sent == []


# ------------------------------------------------------------------ hisob sahifasi

def test_status_and_unlink(client, sms, tg):
    user = make_user(client, sms, PHONE)
    url = f"{API}/users/me/telegram"
    assert client.get(url, headers=user["headers"]).json() == {
        "available": True, "linked": False, "bot_url": "https://t.me/rentplay_test_bot"}
    share_contact(tg)
    assert client.get(url, headers=user["headers"]).json()["linked"] is True
    assert client.delete(url, headers=user["headers"]).status_code == 204
    assert client.get(url, headers=user["headers"]).json()["linked"] is False
    assert links() == []


def test_status_without_bot(client, sms):
    user = make_user(client, sms, PHONE)
    assert client.get(f"{API}/users/me/telegram", headers=user["headers"]).json() == {
        "available": False, "linked": False, "bot_url": None}


def test_status_requires_login(client):
    assert client.get(f"{API}/users/me/telegram").status_code == 401


# ------------------------------------------------------------------ production sozlamalari

def test_production_accepts_telegram_instead_of_eskiz():
    from app.core.config import Settings
    from tests.test_security import PROD_OK

    telegram_only = {**PROD_OK, "sms_provider": "console", "eskiz_email": "", "eskiz_password": "",
                     "telegram_bot_token": "1:abc", "telegram_bot_username": "rentplay_bot"}
    assert Settings(_env_file=None, **telegram_only).telegram_bot_username == "rentplay_bot"


def test_production_never_echoes_codes_for_unlinked_phones(tg):
    """Development'da ulanmagan raqamning kodi terminalga ham chiqadi — production log'iga esa HECH QACHON."""
    from app.core.config import Settings
    from app.modules.auth.service import AuthService
    from tests.conftest import FakeSms
    from tests.test_security import PROD_OK

    settings = Settings(_env_file=None, **{**PROD_OK, "sms_provider": "console", "telegram_bot_token": "1:abc",
                                           "telegram_bot_username": "rentplay_test_bot"})
    sms = FakeSms()

    async def run():
        async with SessionLocal() as db:
            return await AuthService(db, settings, sms, tg)._deliver_otp(PHONE, "123456")

    assert asyncio.run(run()) == "telegram_link"
    assert sms.sent == []
