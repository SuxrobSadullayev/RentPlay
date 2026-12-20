"""Foydalanuvchi o'z profili bilan ishlashi."""

from tests.conftest import sql
from tests.helpers import API, PHONE, age_otps, auth_header, error_code, make_user, register, send_otp


def test_get_and_update_me(client, sms):
    u = make_user(client, sms, PHONE)
    r = client.patch(f"{API}/users/me", headers=u["headers"], json={"first_name": "  Ali  "})
    assert r.status_code == 200
    assert r.json()["first_name"] == "Ali"  # bo'shliqlar olib tashlangan
    assert r.json()["last_name"] == "User"  # yuborilmagan maydon o'zgarmagan

    assert client.get(f"{API}/users/me", headers=u["headers"]).json()["first_name"] == "Ali"


def test_update_me_rejects_empty_body_and_blank_name(client, sms):
    u = make_user(client, sms, PHONE)
    assert client.patch(f"{API}/users/me", headers=u["headers"], json={}).status_code == 422
    assert client.patch(f"{API}/users/me", headers=u["headers"], json={"first_name": "   "}).status_code == 422


def test_users_me_requires_auth(client):
    assert client.get(f"{API}/users/me").status_code == 401


def test_public_profile_hides_private_data(client, sms):
    u = make_user(client, sms, PHONE, first_name="Suxrob", last_name="Sadullayev")
    r = client.get(f"{API}/users/{u['id']}")  # tokensiz — Guest ham ko'ra oladi
    assert r.status_code == 200
    body = r.json()
    assert body["first_name"] == "Suxrob"
    assert body["last_name_initial"] == "S."
    assert "phone" not in body and "last_name" not in body


def test_public_profile_of_blocked_user_is_hidden(client, sms):
    u = make_user(client, sms, PHONE)
    sql("UPDATE users SET status = 'BLOCKED'")
    assert client.get(f"{API}/users/{u['id']}").status_code == 404


def test_public_profile_bad_id(client):
    assert client.get(f"{API}/users/not-a-uuid").status_code == 422
    assert client.get(f"{API}/users/00000000-0000-0000-0000-000000000000").status_code == 404


def test_become_host_is_idempotent(client, sms):
    u = make_user(client, sms, PHONE)
    r1 = client.post(f"{API}/users/me/become-host", headers=u["headers"])
    r2 = client.post(f"{API}/users/me/become-host", headers=u["headers"])
    assert r1.status_code == r2.status_code == 200
    assert r2.json()["roles"] == ["HOST", "RENTER"]
    assert client.get(f"{API}/users/{u['id']}").json()["is_host"] is True
    assert sql("SELECT count(*) FROM audit_logs WHERE action = 'user.become_host'")[0][0] == 1


# ------------------------------------------------------------- parol

def test_change_password_keeps_current_session_only(client, sms):
    current = register(client, sms, password="OldPass123").json()
    other = client.post(f"{API}/auth/login", json={"phone": PHONE, "password": "OldPass123"}).json()

    r = client.post(f"{API}/users/me/password", headers=auth_header(current["access_token"]),
                    json={"current_password": "OldPass123", "new_password": "NewPass123"})
    assert r.status_code == 204

    assert client.get(f"{API}/users/me", headers=auth_header(current["access_token"])).status_code == 200
    assert client.get(f"{API}/users/me", headers=auth_header(other["access_token"])).status_code == 401
    assert client.post(f"{API}/auth/login", json={"phone": PHONE, "password": "NewPass123"}).status_code == 200


def test_change_password_wrong_current(client, sms):
    tokens = register(client, sms, password="OldPass123").json()
    r = client.post(f"{API}/users/me/password", headers=auth_header(tokens["access_token"]),
                    json={"current_password": "wrong-one", "new_password": "NewPass123"})
    assert r.status_code == 401


def test_otp_only_user_cannot_set_password_with_token(client, sms):
    tokens = register(client, sms, password=None).json()
    r = client.post(f"{API}/users/me/password", headers=auth_header(tokens["access_token"]),
                    json={"current_password": "x", "new_password": "NewPass123"})
    assert error_code(r) == "PASSWORD_NOT_SET"


# ------------------------------------------------------------- sessiyalar

def test_list_and_revoke_sessions(client, sms):
    phone = register(client, sms, password="Secret123").json()
    laptop = client.post(f"{API}/auth/login", json={"phone": PHONE, "password": "Secret123"},
                         headers={"User-Agent": "Laptop Firefox"}).json()

    sessions = client.get(f"{API}/auth/sessions", headers=auth_header(phone["access_token"])).json()
    assert len(sessions) == 2
    assert sum(s["is_current"] for s in sessions) == 1
    laptop_session = next(s for s in sessions if s["user_agent"] == "Laptop Firefox")

    # Telefondan noutbukni chiqarib yuboramiz.
    r = client.delete(f"{API}/auth/sessions/{laptop_session['id']}", headers=auth_header(phone["access_token"]))
    assert r.status_code == 204
    assert client.get(f"{API}/users/me", headers=auth_header(laptop["access_token"])).status_code == 401
    assert len(client.get(f"{API}/auth/sessions", headers=auth_header(phone["access_token"])).json()) == 1


def test_cannot_revoke_someone_elses_session(client, sms):
    a = make_user(client, sms, PHONE)
    b = make_user(client, sms, "+998911111111")
    b_session = client.get(f"{API}/auth/sessions", headers=b["headers"]).json()[0]["id"]

    r = client.delete(f"{API}/auth/sessions/{b_session}", headers=a["headers"])
    assert r.status_code == 404  # boshqa odamning sessiyasi "mavjud emas" deb ko'rinadi
    assert client.get(f"{API}/users/me", headers=b["headers"]).status_code == 200
