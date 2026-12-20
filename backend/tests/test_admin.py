"""Admin panel: ruxsatlar ierarxiyasi, bloklash, rollar, audit log."""

from datetime import UTC, datetime, timedelta

from app.cli import main as cli_main
from tests.conftest import sql
from tests.helpers import API, error_code, make_user

ADMIN_PHONE = "+998900000001"
SUPER_PHONE = "+998900000002"
USER_PHONE = "+998901234567"


def setup_people(client, sms):
    return (
        make_user(client, sms, SUPER_PHONE, roles=("SUPER_ADMIN",), first_name="Super"),
        make_user(client, sms, ADMIN_PHONE, roles=("ADMIN",), first_name="Admin"),
        make_user(client, sms, USER_PHONE, first_name="Oddiy"),
    )


def block(client, actor, target_id, **extra):
    body = {"status": "BLOCKED", "reason": "Firibgarlik shubhasi", **extra}
    return client.patch(f"{API}/admin/users/{target_id}/status", headers=actor["headers"], json=body)


# ------------------------------------------------------------- kirish huquqi

def test_regular_user_cannot_access_admin(client, sms):
    _, _, user = setup_people(client, sms)
    r = client.get(f"{API}/admin/users", headers=user["headers"])
    assert r.status_code == 403
    assert error_code(r) == "FORBIDDEN"


def test_guest_cannot_access_admin(client):
    assert client.get(f"{API}/admin/users").status_code == 401


def test_admin_cannot_see_audit_logs_but_super_admin_can(client, sms):
    super_admin, admin, _ = setup_people(client, sms)
    assert client.get(f"{API}/admin/audit-logs", headers=admin["headers"]).status_code == 403
    assert client.get(f"{API}/admin/audit-logs", headers=super_admin["headers"]).status_code == 200


# ------------------------------------------------------------- ro'yxat

def test_list_users_search_filter_paginate(client, sms):
    super_admin, admin, user = setup_people(client, sms)
    h = admin["headers"]

    page = client.get(f"{API}/admin/users", headers=h, params={"limit": 2}).json()
    assert page["total"] == 3 and len(page["items"]) == 2 and page["limit"] == 2

    by_name = client.get(f"{API}/admin/users", headers=h, params={"q": "oddiy"}).json()
    assert [u["id"] for u in by_name["items"]] == [user["id"]]

    by_phone = client.get(f"{API}/admin/users", headers=h, params={"q": "0000002"}).json()
    assert [u["id"] for u in by_phone["items"]] == [super_admin["id"]]

    admins = client.get(f"{API}/admin/users", headers=h, params={"role": "ADMIN"}).json()
    assert [u["id"] for u in admins["items"]] == [admin["id"]]

    # "%" oddiy belgi sifatida qidiriladi, hamma narsaga mos kelmaydi.
    assert client.get(f"{API}/admin/users", headers=h, params={"q": "%"}).json()["total"] == 0


def test_list_users_limit_bounds(client, sms):
    _, admin, _ = setup_people(client, sms)
    assert client.get(f"{API}/admin/users", headers=admin["headers"], params={"limit": 101}).status_code == 422


# ------------------------------------------------------------- bloklash

def test_admin_blocks_user(client, sms):
    _, admin, user = setup_people(client, sms)
    r = block(client, admin, user["id"])
    assert r.status_code == 200
    assert r.json()["status"] == "BLOCKED"
    assert r.json()["status_reason"] == "Firibgarlik shubhasi"

    # Bloklangan foydalanuvchining tokeni darhol ishlamay qoladi.
    assert client.get(f"{API}/users/me", headers=user["headers"]).status_code in (401, 403)

    # Audit log yozilgan: kim, kimni, nima uchun.
    actor, action, data = sql("SELECT actor_id::text, action, data FROM audit_logs WHERE action = 'user.block'")[0]
    assert actor == admin["id"] and data["reason"] == "Firibgarlik shubhasi"


def test_block_requires_reason(client, sms):
    _, admin, user = setup_people(client, sms)
    r = client.patch(f"{API}/admin/users/{user['id']}/status", headers=admin["headers"], json={"status": "BLOCKED"})
    assert r.status_code == 422


def test_unblock(client, sms):
    _, admin, user = setup_people(client, sms)
    block(client, admin, user["id"])
    r = client.patch(f"{API}/admin/users/{user['id']}/status", headers=admin["headers"], json={"status": "ACTIVE"})
    assert r.status_code == 200
    assert r.json()["status"] == "ACTIVE" and r.json()["status_reason"] is None
    login = client.post(f"{API}/auth/login", json={"phone": USER_PHONE, "password": "Secret123"})
    assert login.status_code == 200


def test_temporary_block_expires(client, sms):
    _, admin, user = setup_people(client, sms)
    until = (datetime.now(UTC) + timedelta(days=1)).isoformat()
    assert block(client, admin, user["id"], blocked_until=until).status_code == 200
    assert client.post(f"{API}/auth/login", json={"phone": USER_PHONE, "password": "Secret123"}).status_code == 403

    # Muddat o'tdi (vaqtni simulyatsiya qilamiz) — foydalanuvchi yana kira oladi.
    sql("UPDATE users SET blocked_until = now() - interval '1 minute' WHERE id = %s", user["id"])
    assert client.post(f"{API}/auth/login", json={"phone": USER_PHONE, "password": "Secret123"}).status_code == 200


def test_blocked_until_must_be_future(client, sms):
    _, admin, user = setup_people(client, sms)
    past = (datetime.now(UTC) - timedelta(days=1)).isoformat()
    assert block(client, admin, user["id"], blocked_until=past).status_code == 422


def test_admin_cannot_block_admin_or_super_admin(client, sms):
    super_admin, admin, _ = setup_people(client, sms)
    other_admin = make_user(client, sms, "+998900000003", roles=("ADMIN",))
    assert error_code(block(client, admin, other_admin["id"])) == "TARGET_PROTECTED"
    assert error_code(block(client, admin, super_admin["id"])) == "TARGET_PROTECTED"


def test_super_admin_can_block_admin_but_not_super_admin(client, sms):
    super_admin, admin, _ = setup_people(client, sms)
    other_super = make_user(client, sms, "+998900000004", roles=("SUPER_ADMIN",))
    assert block(client, super_admin, admin["id"]).status_code == 200
    assert error_code(block(client, super_admin, other_super["id"])) == "TARGET_PROTECTED"


def test_nobody_can_block_themselves(client, sms):
    super_admin, admin, _ = setup_people(client, sms)
    assert error_code(block(client, admin, admin["id"])) == "SELF_ACTION_FORBIDDEN"
    assert error_code(block(client, super_admin, super_admin["id"])) == "SELF_ACTION_FORBIDDEN"


# ------------------------------------------------------------- rollar

def test_super_admin_grants_and_revokes_admin(client, sms):
    super_admin, _, user = setup_people(client, sms)
    h = super_admin["headers"]

    r = client.post(f"{API}/admin/users/{user['id']}/roles", headers=h, json={"role": "ADMIN"})
    assert r.status_code == 200 and "ADMIN" in r.json()["roles"]
    assert client.get(f"{API}/admin/users", headers=user["headers"]).status_code == 200  # endi admin

    r = client.delete(f"{API}/admin/users/{user['id']}/roles/ADMIN", headers=h)
    assert r.status_code == 200 and "ADMIN" not in r.json()["roles"]
    assert client.get(f"{API}/admin/users", headers=user["headers"]).status_code == 403

    actions = [a for (a,) in sql("SELECT action FROM audit_logs ORDER BY created_at")]
    assert actions == ["role.grant", "role.revoke"]


def test_admin_cannot_grant_roles(client, sms):
    _, admin, user = setup_people(client, sms)
    r = client.post(f"{API}/admin/users/{user['id']}/roles", headers=admin["headers"], json={"role": "ADMIN"})
    assert r.status_code == 403


def test_super_admin_role_cannot_be_granted_via_api(client, sms):
    super_admin, _, user = setup_people(client, sms)
    r = client.post(f"{API}/admin/users/{user['id']}/roles", headers=super_admin["headers"],
                    json={"role": "SUPER_ADMIN"})
    assert r.status_code == 422


def test_super_admin_cannot_change_own_roles(client, sms):
    super_admin, _, _ = setup_people(client, sms)
    r = client.delete(f"{API}/admin/users/{super_admin['id']}/roles/ADMIN", headers=super_admin["headers"])
    assert error_code(r) == "SELF_ACTION_FORBIDDEN"


# ------------------------------------------------------------- CLI

def test_cli_creates_super_admin(client, capsys):
    cli_main(["create-superadmin", "--phone", "90 555 55 55", "--first-name", "Boss",
              "--last-name", "One", "--password", "SuperSecret1"])
    assert "yaratildi" in capsys.readouterr().out

    login = client.post(f"{API}/auth/login", json={"phone": "+998905555555", "password": "SuperSecret1"})
    assert login.status_code == 200
    assert "SUPER_ADMIN" in login.json()["user"]["roles"]

    cli_main(["create-superadmin", "--phone", "+998905555555"])
    assert "allaqachon" in capsys.readouterr().out
