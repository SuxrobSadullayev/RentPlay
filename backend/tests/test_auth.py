"""Auth oqimlarini to'liq HTTP orqali tekshirish (integratsion testlar)."""

from tests.conftest import sql

PHONE = "+998901234567"
API = "/api/v1/auth"


# ---------------------------------------------------------------- yordamchilar

def send_otp(client, purpose: str, phone: str = PHONE):
    return client.post(f"{API}/send-otp", json={"phone": phone, "purpose": purpose})


def age_otps(seconds: int, phone: str = PHONE) -> None:
    """Vaqt o'tganini simulyatsiya qilish: kodlarni "eskiroq" qilib qo'yamiz."""
    sql(
        "UPDATE otp_codes SET created_at = created_at - make_interval(secs => %s),"
        " expires_at = expires_at - make_interval(secs => %s) WHERE phone = %s",
        seconds, seconds, phone,
    )


def register(client, sms, password: str | None = "Secret123", phone: str = PHONE):
    assert send_otp(client, "REGISTER", phone).status_code == 200
    body = {
        "first_name": "Suxrob",
        "last_name": "Sadullayev",
        "phone": phone,
        "code": sms.last_code(phone),
        "accept_terms": True,
    }
    if password:
        body["password"] = password
    return client.post(f"{API}/register", json=body)


def auth_header(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def error_code(response) -> str:
    return response.json()["error"]["code"]


# -------------------------------------------------------------- ro'yxatdan o'tish

def test_register_full_flow(client, sms):
    r = register(client, sms)

    assert r.status_code == 201
    data = r.json()
    assert data["user"]["phone"] == PHONE
    assert data["user"]["roles"] == ["RENTER"]
    assert data["user"]["phone_verified"] is True
    assert data["user"]["has_password"] is True
    assert "password_hash" not in data["user"]

    me = client.get(f"{API}/me", headers=auth_header(data["access_token"]))
    assert me.status_code == 200
    assert me.json()["first_name"] == "Suxrob"


def test_phone_in_any_format_is_stored_normalized(client, sms):
    assert send_otp(client, "REGISTER", "90 123 45 67").status_code == 200
    assert sms.sent[-1][0] == PHONE


def test_password_and_otp_stored_hashed(client, sms):
    register(client, sms, password="Secret123")
    (password_hash,) = sql("SELECT password_hash FROM users")[0]
    assert password_hash.startswith("$argon2id$")
    (code_hash,) = sql("SELECT code_hash FROM otp_codes")[0]
    assert len(code_hash) == 64 and not code_hash.isdigit()


def test_register_requires_terms(client, sms):
    send_otp(client, "REGISTER")
    r = client.post(f"{API}/register", json={
        "first_name": "A", "last_name": "B", "phone": PHONE,
        "code": sms.last_code(PHONE), "accept_terms": False,
    })
    assert r.status_code == 422


def test_cannot_register_same_phone_twice(client, sms):
    register(client, sms)
    r = send_otp(client, "REGISTER")
    assert r.status_code == 409
    assert error_code(r) == "PHONE_ALREADY_REGISTERED"


# ------------------------------------------------------------------- OTP qoidalari

def test_wrong_code_counts_attempts_then_locks(client, sms):
    send_otp(client, "REGISTER")
    right_code = sms.last_code(PHONE)
    wrong_code = "000000" if right_code != "000000" else "111111"
    body = {"first_name": "A", "last_name": "B", "phone": PHONE, "accept_terms": True}

    for _ in range(5):
        r = client.post(f"{API}/register", json={**body, "code": wrong_code})
        assert error_code(r) == "OTP_INVALID"

    # 5 ta xatodan keyin to'g'ri kod ham qabul qilinmaydi (brute-force himoyasi).
    r = client.post(f"{API}/register", json={**body, "code": right_code})
    assert r.status_code == 429
    assert error_code(r) == "OTP_TOO_MANY_ATTEMPTS"


def test_code_cannot_be_used_twice(client, sms):
    register(client, sms)
    code = sms.last_code(PHONE)
    sql("DELETE FROM users")
    r = client.post(f"{API}/register", json={
        "first_name": "A", "last_name": "B", "phone": PHONE, "code": code, "accept_terms": True,
    })
    assert error_code(r) == "OTP_EXPIRED"


def test_expired_code_rejected(client, sms):
    send_otp(client, "REGISTER")
    age_otps(6 * 60)  # 5 daqiqalik muddatdan o'tdi
    r = client.post(f"{API}/register", json={
        "first_name": "A", "last_name": "B", "phone": PHONE,
        "code": sms.last_code(PHONE), "accept_terms": True,
    })
    assert error_code(r) == "OTP_EXPIRED"


def test_only_latest_code_is_valid(client, sms):
    send_otp(client, "REGISTER")
    first = sms.last_code(PHONE)
    age_otps(61)
    send_otp(client, "REGISTER")
    second = sms.last_code(PHONE)
    if first == second:
        return  # 1/10^6 ehtimol bilan bir xil kod chiqishi mumkin
    r = client.post(f"{API}/register", json={
        "first_name": "A", "last_name": "B", "phone": PHONE, "code": first, "accept_terms": True,
    })
    assert error_code(r) == "OTP_INVALID"


def test_resend_too_soon(client, sms):
    send_otp(client, "REGISTER")
    r = send_otp(client, "REGISTER")
    assert r.status_code == 429
    assert error_code(r) == "OTP_RESEND_TOO_SOON"


def test_hourly_limit(client, sms):
    for _ in range(5):
        assert send_otp(client, "REGISTER").status_code == 200
        age_otps(61)
    r = send_otp(client, "REGISTER")
    assert r.status_code == 429
    assert error_code(r) == "OTP_HOURLY_LIMIT"


def test_register_code_cannot_be_used_for_login(client, sms):
    register(client, sms)
    age_otps(61)
    send_otp(client, "RESET_PASSWORD")
    reset_code = sms.last_code(PHONE)
    r = client.post(f"{API}/verify-otp", json={"phone": PHONE, "code": reset_code})
    assert error_code(r) == "OTP_EXPIRED"  # LOGIN uchun kod so'ralmagan


def test_login_otp_for_unknown_phone(client, sms):
    r = send_otp(client, "LOGIN")
    assert r.status_code == 404


# ---------------------------------------------------------------------- login

def test_login_with_password(client, sms):
    register(client, sms, password="Secret123")
    r = client.post(f"{API}/login", json={"phone": PHONE, "password": "Secret123"})
    assert r.status_code == 200
    assert r.json()["access_token"]


def test_login_wrong_password_and_unknown_phone_look_the_same(client, sms):
    register(client, sms, password="Secret123")
    wrong = client.post(f"{API}/login", json={"phone": PHONE, "password": "nope-nope"})
    unknown = client.post(f"{API}/login", json={"phone": "+998911111111", "password": "nope-nope"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


def test_otp_only_user_cannot_login_with_password(client, sms):
    register(client, sms, password=None)
    r = client.post(f"{API}/login", json={"phone": PHONE, "password": "anything"})
    assert r.status_code == 401


def test_login_with_otp(client, sms):
    register(client, sms, password=None)
    age_otps(61)
    send_otp(client, "LOGIN")
    r = client.post(f"{API}/verify-otp", json={"phone": PHONE, "code": sms.last_code(PHONE)})
    assert r.status_code == 200


def test_blocked_user_cannot_login(client, sms):
    register(client, sms, password="Secret123")
    sql("UPDATE users SET status = 'BLOCKED'")
    r = client.post(f"{API}/login", json={"phone": PHONE, "password": "Secret123"})
    assert r.status_code == 403
    assert error_code(r) == "ACCOUNT_INACTIVE"


def test_blocked_user_token_stops_working(client, sms):
    token = register(client, sms).json()["access_token"]
    sql("UPDATE users SET status = 'BLOCKED'")
    assert client.get(f"{API}/me", headers=auth_header(token)).status_code == 403


# --------------------------------------------------------------- tokenlar

def test_me_requires_token(client):
    r = client.get(f"{API}/me")
    assert r.status_code == 401
    assert error_code(r) == "NOT_AUTHENTICATED"


def test_me_rejects_garbage_token(client):
    r = client.get(f"{API}/me", headers=auth_header("not.a.jwt"))
    assert r.status_code == 401
    assert error_code(r) == "INVALID_TOKEN"


def test_refresh_rotates_token(client, sms):
    tokens = register(client, sms).json()
    r = client.post(f"{API}/refresh", json={"refresh_token": tokens["refresh_token"]})
    assert r.status_code == 200
    new = r.json()
    assert new["refresh_token"] != tokens["refresh_token"]
    assert client.get(f"{API}/me", headers=auth_header(new["access_token"])).status_code == 200


def test_reused_refresh_token_kills_session(client, sms):
    tokens = register(client, sms).json()
    old = tokens["refresh_token"]
    new = client.post(f"{API}/refresh", json={"refresh_token": old}).json()

    # Eski token yana keldi -> o'g'irlik belgisi.
    r = client.post(f"{API}/refresh", json={"refresh_token": old})
    assert r.status_code == 401

    # Endi yangi token ham, access token ham ishlamaydi: sessiya yopildi.
    assert client.post(f"{API}/refresh", json={"refresh_token": new["refresh_token"]}).status_code == 401
    assert client.get(f"{API}/me", headers=auth_header(new["access_token"])).status_code == 401


def test_logout_revokes_access_and_refresh(client, sms):
    tokens = register(client, sms).json()
    headers = auth_header(tokens["access_token"])

    assert client.post(f"{API}/logout", headers=headers).status_code == 204
    r = client.get(f"{API}/me", headers=headers)
    assert r.status_code == 401
    assert error_code(r) == "SESSION_REVOKED"
    assert client.post(f"{API}/refresh", json={"refresh_token": tokens["refresh_token"]}).status_code == 401


def test_logout_only_closes_current_device(client, sms):
    phone_session = register(client, sms, password="Secret123").json()
    laptop = client.post(f"{API}/login", json={"phone": PHONE, "password": "Secret123"}).json()

    client.post(f"{API}/logout", headers=auth_header(laptop["access_token"]))
    assert client.get(f"{API}/me", headers=auth_header(phone_session["access_token"])).status_code == 200


# --------------------------------------------------------------- parol tiklash

def test_reset_password_flow(client, sms):
    old_session = register(client, sms, password="OldPass123").json()
    age_otps(61)
    send_otp(client, "RESET_PASSWORD")
    r = client.post(f"{API}/reset-password", json={
        "phone": PHONE, "code": sms.last_code(PHONE), "new_password": "NewPass123",
    })
    assert r.status_code == 204

    # Eski parol ishlamaydi, yangisi ishlaydi, eski sessiyalar yopilgan.
    assert client.post(f"{API}/login", json={"phone": PHONE, "password": "OldPass123"}).status_code == 401
    assert client.post(f"{API}/login", json={"phone": PHONE, "password": "NewPass123"}).status_code == 200
    assert client.get(f"{API}/me", headers=auth_header(old_session["access_token"])).status_code == 401
