"""Testlar uchun umumiy yordamchilar."""

import io

from PIL import Image

from tests.conftest import sql

PHONE = "+998901234567"
API = "/api/v1"


def send_otp(client, purpose: str, phone: str = PHONE):
    return client.post(f"{API}/auth/send-otp", json={"phone": phone, "purpose": purpose})


def age_otps(seconds: int, phone: str = PHONE) -> None:
    """Vaqt o'tganini simulyatsiya qilish: kodlarni "eskiroq" qilib qo'yamiz."""
    sql(
        "UPDATE otp_codes SET created_at = created_at - make_interval(secs => %s),"
        " expires_at = expires_at - make_interval(secs => %s) WHERE phone = %s",
        seconds, seconds, phone,
    )


def register(client, sms, password: str | None = "Secret123", phone: str = PHONE,
             first_name: str = "Suxrob", last_name: str = "Sadullayev"):
    assert send_otp(client, "REGISTER", phone).status_code == 200
    body = {
        "first_name": first_name,
        "last_name": last_name,
        "phone": phone,
        "code": sms.last_code(phone),
        "accept_terms": True,
    }
    if password:
        body["password"] = password
    return client.post(f"{API}/auth/register", json=body)


def make_user(client, sms, phone: str, roles: tuple[str, ...] = (), first_name: str = "Test",
              last_name: str = "User") -> dict:
    """Foydalanuvchi yaratib, kerakli rollarni beradi va {id, token, headers} qaytaradi."""
    data = register(client, sms, phone=phone, first_name=first_name, last_name=last_name).json()
    user_id = data["user"]["id"]
    for role in roles:
        sql("INSERT INTO user_roles (user_id, role) VALUES (%s, %s)", user_id, role)
    return {"id": user_id, "token": data["access_token"], "headers": auth_header(data["access_token"])}


def auth_header(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def error_code(response) -> str:
    return response.json()["error"]["code"]


def image_bytes(fmt: str = "JPEG", size: tuple[int, int] = (800, 600), color=(200, 30, 30), **save_kw) -> bytes:
    """Xotirada haqiqiy rasm yasash (diskda fayl kerak emas)."""
    out = io.BytesIO()
    Image.new("RGB", size, color).save(out, fmt, **save_kw)
    return out.getvalue()
