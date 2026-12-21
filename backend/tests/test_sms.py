"""Eskiz SMS provayderi — soxta HTTP transport bilan (haqiqiy SMS yuborilmaydi)."""

import asyncio

import httpx
import pytest

from app.core.sms import EskizSmsSender, SmsUnavailable


class FakeEskiz:
    def __init__(self, sms_status=200, expired_once=False):
        self.calls: list[tuple[str, dict, str | None]] = []
        self.sms_status, self.expired_once = sms_status, expired_once
        self.logins = 0

    def handler(self, request: httpx.Request) -> httpx.Response:
        form = dict(httpx.QueryParams(request.content.decode()))
        self.calls.append((request.url.path, form, request.headers.get("authorization")))
        if request.url.path.endswith("/auth/login"):
            self.logins += 1
            if form.get("password") != "to'g'ri":
                return httpx.Response(401, json={"message": "Invalid credentials"})
            return httpx.Response(200, json={"data": {"token": f"token-{self.logins}"}})
        if self.expired_once and request.headers["authorization"] == "Bearer token-1":
            return httpx.Response(401, json={"message": "Expired"})
        return httpx.Response(self.sms_status, json={"id": "1", "status": "waiting"})


def sender(fake: FakeEskiz, password="to'g'ri") -> EskizSmsSender:
    return EskizSmsSender("https://notify.eskiz.uz/api", "a@b.uz", password, "4546",
                          transport=httpx.MockTransport(fake.handler))


def test_sends_with_token_and_reuses_it():
    fake = FakeEskiz()
    s = sender(fake)

    async def run():
        await s.send("+998901234567", "Kod: 123456")
        await s.send("+998901234568", "Kod: 654321")

    asyncio.run(run())
    paths = [c[0] for c in fake.calls]
    assert paths == ["/api/auth/login", "/api/message/sms/send", "/api/message/sms/send"]  # bitta login
    _, form, auth = fake.calls[1]
    assert form == {"mobile_phone": "998901234567", "message": "Kod: 123456", "from": "4546"}
    assert auth == "Bearer token-1"


def test_relogins_once_when_token_expired():
    fake = FakeEskiz(expired_once=True)
    asyncio.run(sender(fake).send("+998901234567", "Kod"))
    assert fake.logins == 2
    assert fake.calls[-1][2] == "Bearer token-2"


@pytest.mark.parametrize("fake,password", [(FakeEskiz(sms_status=500), "to'g'ri"), (FakeEskiz(), "noto'g'ri")])
def test_failure_becomes_503(fake, password, caplog):
    with pytest.raises(SmsUnavailable):
        asyncio.run(sender(fake, password).send("+998901234567", "Kod: 999111"))
    assert "Eskiz SMS yuborilmadi" in caplog.text  # xato ko'rinadi (logger o'chib qolmagan)
    # Telefon va kod log'ga tushmasin.
    assert "999111" not in caplog.text and "998901234567" not in caplog.text


def test_network_error_becomes_503():
    def boom(request):
        raise httpx.ConnectError("tarmoq yo'q")

    s = EskizSmsSender("https://notify.eskiz.uz/api", "a@b.uz", "p", "4546", transport=httpx.MockTransport(boom))
    with pytest.raises(SmsUnavailable):
        asyncio.run(s.send("+998901234567", "Kod"))
