"""Redis qismlari: rate limiting va bir nechta worker o'rtasida chat hub (fakeredis bilan)."""

import asyncio
import uuid

import pytest
from fakeredis import FakeAsyncRedis, FakeServer

from app.core.config import get_settings
from app.core.ratelimit import MemoryRateLimiter, RedisRateLimiter
from app.modules.messaging.hub import ChatHub
from tests.helpers import API, error_code, register

PHONE = "+998905555555"
PASSWORD = "Juda-Kuchli-Parol-123"


# ------------------------------------------------------------- limiter'lar

@pytest.mark.parametrize("make", [MemoryRateLimiter, lambda: RedisRateLimiter(FakeAsyncRedis())])
def test_limiter_allows_up_to_limit(make):
    limiter = make()

    async def run():
        results = [await limiter.hit("k", 3, 60) for _ in range(5)]
        other = await limiter.hit("boshqa", 3, 60)
        return results, other

    results, other = asyncio.run(run())
    assert results == [True, True, True, False, False]
    assert other is True  # kalitlar alohida


def test_redis_limiter_is_shared_between_workers():
    """Ikki worker bitta Redis'ni ishlatadi — hisob umumiy (xotiradagi limiter buni qilolmaydi)."""
    server = FakeServer()
    worker1 = RedisRateLimiter(FakeAsyncRedis(server=server))
    worker2 = RedisRateLimiter(FakeAsyncRedis(server=server))

    async def run():
        return [await w.hit("login:phone:x", 2, 60) for w in (worker1, worker2, worker1)]

    assert asyncio.run(run()) == [True, True, False]


def test_redis_limiter_key_expires():
    redis = FakeAsyncRedis()

    async def run():
        await RedisRateLimiter(redis).hit("k", 1, 60)
        return await redis.ttl(next(iter(await redis.keys("ratelimit:k:*"))))

    assert 0 < asyncio.run(run()) <= 60


# ------------------------------------------------------------- parol bilan kirish

@pytest.fixture
def user(client, sms):
    return register(client, sms, password=PASSWORD, phone=PHONE).json()


def login(client, password, phone=PHONE):
    # IP — request.client.host (testlarda hamma so'rov bitta "testclient" manzilidan).
    # X-Forwarded-For sarlavhasiga ishonilmaydi: uni istalgan mijoz soxtalashtira oladi.
    # Production'da haqiqiy IP'ni nginx beradi (uvicorn --proxy-headers, docs/DEPLOY.md).
    return client.post(f"{API}/auth/login", json={"phone": phone, "password": password})


def test_password_login_rate_limited_per_phone(client, user, monkeypatch):
    monkeypatch.setattr(get_settings(), "login_attempts_per_phone", 3)
    for _ in range(3):
        assert login(client, "noto'g'ri-parol-1").status_code == 401
    r = login(client, PASSWORD)  # to'g'ri parol ham — chegara oshgan
    assert r.status_code == 429 and error_code(r) == "LOGIN_RATE_LIMIT"


def test_password_login_rate_limited_per_ip(client, sms, user, monkeypatch):
    monkeypatch.setattr(get_settings(), "login_attempts_per_ip", 4)
    for i in range(4):
        login(client, "noto'g'ri", phone=f"+99890000000{i}")
    assert error_code(login(client, PASSWORD)) == "LOGIN_RATE_LIMIT"


def test_successful_login_under_limit(client, user):
    assert login(client, PASSWORD).status_code == 200


# ------------------------------------------------------------- chat hub, bir nechta worker

class FakeSocket:
    def __init__(self):
        self.received = []

    async def send_json(self, data):
        self.received.append(data)


def test_hub_delivers_across_workers():
    """Renter 1-worker'ga, host 2-worker'ga ulangan. 1-worker'dagi publish host'ga yetib boradi."""
    server = FakeServer()
    worker1, worker2 = ChatHub(), ChatHub()
    worker1.attach_redis(FakeAsyncRedis(server=server, decode_responses=True))
    worker2.attach_redis(FakeAsyncRedis(server=server, decode_responses=True))
    host_id, stranger_id = uuid.uuid4(), uuid.uuid4()
    host_socket, stranger_socket = FakeSocket(), FakeSocket()
    worker2.connect(host_id, host_socket)
    worker2.connect(stranger_id, stranger_socket)

    async def run():
        ready1, ready2 = asyncio.Event(), asyncio.Event()
        listeners = [asyncio.create_task(worker1.listen(ready1)), asyncio.create_task(worker2.listen(ready2))]
        await ready1.wait()
        await ready2.wait()
        await worker1.publish([host_id], {"type": "message", "body": "salom"})
        for _ in range(50):
            if host_socket.received:
                break
            await asyncio.sleep(0.01)
        for task in listeners:
            task.cancel()
        await asyncio.gather(*listeners, return_exceptions=True)

    asyncio.run(run())
    assert host_socket.received == [{"type": "message", "body": "salom"}]
    assert stranger_socket.received == []


def test_hub_without_redis_delivers_locally():
    hub = ChatHub()
    user_id, socket = uuid.uuid4(), FakeSocket()
    hub.connect(user_id, socket)
    asyncio.run(hub.publish([user_id], {"type": "ping"}))
    assert socket.received == [{"type": "ping"}]
