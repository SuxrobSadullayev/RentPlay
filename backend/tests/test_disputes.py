"""Nizolar: kim/qachon ochadi, dalillar, admin qarori, depozit va bron natijasi."""

import pytest

from tests.conftest import sql
from tests.helpers import API, error_code, image_bytes, make_user
from tests.test_bookings import ADMIN_PHONE, HOST_PHONE, RENTER2_PHONE, RENTER_PHONE, act, get, publish, seeded  # noqa: F401
from tests.test_handovers import hand_over, paid_booking, return_console

ADMIN2_PHONE = "+998908888888"
DEPOSIT = 100_000_000  # payload() standarti: 1 mln so'm


@pytest.fixture
def host(client, sms):
    return make_user(client, sms, HOST_PHONE, roles=("HOST",))


@pytest.fixture
def admin(client, sms):
    return make_user(client, sms, ADMIN_PHONE, roles=("ADMIN",))


@pytest.fixture
def renter(client, sms):
    return make_user(client, sms, RENTER_PHONE)


@pytest.fixture
def listing(client, host, admin):
    return publish(client, host, admin)


@pytest.fixture
def returned(client, host, renter, listing):
    """Konsol qaytarilgan, host depozitni olgan — RETURN_PENDING."""
    b = paid_booking(client, host, renter, listing)
    hand_over(client, host, b, deposit_received="true")
    act(client, renter, b["id"], "start")
    return_console(client, renter, b)
    return b


@pytest.fixture
def active(client, host, renter, listing):
    b = paid_booking(client, host, renter, listing)
    hand_over(client, host, b)
    act(client, renter, b["id"], "start")
    return b


def open_dispute(client, user, booking, category="DAMAGE", description="Joystick tugmasi singan, ishlamaydi",
                 **extra):
    return client.post(f"{API}/bookings/{booking['id']}/disputes",
                       json={"category": category, "description": description, **extra}, headers=user["headers"])


def evidence(client, user, dispute, note=None, image=False):
    files = {"image": ("e.jpg", image_bytes(), "image/jpeg")} if image else None
    return client.post(f"{API}/disputes/{dispute['id']}/evidence", data={"note": note} if note else {},
                       files=files, headers=user["headers"])


def take(client, admin, dispute):
    return client.post(f"{API}/admin/disputes/{dispute['id']}/take", headers=admin["headers"])


def resolve(client, admin, dispute, **fields):
    body = {"resolution": "HOST_FAVOR", "decision": "Rasmlar zararni tasdiqlaydi", "booking_outcome": "COMPLETED",
            **fields}
    return client.post(f"{API}/admin/disputes/{dispute['id']}/resolve", json=body, headers=admin["headers"])


def booking_row(b) -> tuple:
    return sql("SELECT status, deposit_status FROM bookings WHERE id = %s", b["id"])[0]


# ------------------------------------------------------------- ochish qoidalari

def test_host_opens_damage_dispute(client, host, renter, returned):
    r = open_dispute(client, host, returned, claimed_amount=50_000_000)
    assert r.status_code == 201, r.text
    d = r.json()
    assert (d["status"], d["opened_by"], d["claimed_amount"]) == ("OPEN", "HOST", 50_000_000)
    assert booking_row(returned) == ("DISPUTED", "DISPUTED")
    body = get(client, renter, returned["id"]).json()
    assert body["expires_at"] is None and body["damage_report"].startswith("Joystick")
    # Renter ham nizoni ko'radi.
    assert client.get(f"{API}/bookings/{returned['id']}/dispute", headers=renter["headers"]).json()["id"] == d["id"]


def test_renter_disputes_instead_of_confirming(client, host, renter, listing):
    b = paid_booking(client, host, renter, listing)
    hand_over(client, host, b)
    r = open_dispute(client, renter, b, category="NOT_AS_DESCRIBED", description="Konsol yoqilmayapti, ekran qora")
    assert r.status_code == 201
    assert act(client, renter, b["id"], "start").status_code == 409  # endi tasdiqlab bo'lmaydi


@pytest.mark.parametrize("who,category,code", [
    ("renter", "DAMAGE", "DISPUTE_NOT_ALLOWED"),  # RETURN_PENDING'da renter nizo ochmaydi
    ("host", "NOT_AS_DESCRIBED", "CATEGORY_NOT_ALLOWED"),
])
def test_open_rules(client, host, renter, returned, who, category, code):
    r = open_dispute(client, {"host": host, "renter": renter}[who], returned, category=category)
    assert r.status_code == 409 and error_code(r) == code


def test_cannot_dispute_before_handover(client, host, renter, listing):
    b = paid_booking(client, host, renter, listing)
    assert error_code(open_dispute(client, renter, b, category="OTHER")) == "DISPUTE_NOT_ALLOWED"


def test_not_returned_only_after_end_date(client, host, active):
    r = open_dispute(client, host, active, category="NOT_RETURNED", description="Konsolni qaytarmayapti")
    assert error_code(r) == "RENTAL_NOT_OVER"
    sql("UPDATE bookings SET start_date = current_date - 3, end_date = current_date - 1 WHERE id = %s", active["id"])
    assert open_dispute(client, host, active, category="NOT_RETURNED",
                        description="Konsolni qaytarmayapti").status_code == 201


def test_only_host_claims_money(client, renter, active):
    r = open_dispute(client, renter, active, category="NOT_AS_DESCRIBED", claimed_amount=1000)
    assert error_code(r) == "CLAIM_HOST_ONLY"


def test_one_dispute_per_booking(client, host, returned):
    open_dispute(client, host, returned)
    assert error_code(open_dispute(client, host, returned)) == "DISPUTE_NOT_ALLOWED"


def test_stranger(client, sms, host, returned):
    d = open_dispute(client, host, returned).json()
    stranger = make_user(client, sms, RENTER2_PHONE)
    assert open_dispute(client, stranger, returned).status_code == 404
    assert client.get(f"{API}/bookings/{returned['id']}/dispute", headers=stranger["headers"]).status_code == 404
    assert evidence(client, stranger, d, note="Begona dalil").status_code == 404


# ------------------------------------------------------------- dalillar

def test_both_parties_add_evidence(client, host, renter, returned):
    d = open_dispute(client, host, returned).json()
    evidence(client, host, d, note="Mana singan tugma", image=True)
    r = evidence(client, renter, d, note="Men berganimda butun edi, dalolatnomadagi rasmga qarang")
    items = r.json()["evidence"]
    assert [(e["party"], e["image"] is not None) for e in items] == [("HOST", True), ("RENTER", False)]
    assert evidence(client, renter, d).status_code == 400  # bo'sh


def test_evidence_image_limit(client, host, returned, monkeypatch):
    from app.modules.disputes import service
    monkeypatch.setattr(service, "MAX_EVIDENCE_IMAGES", 1)
    d = open_dispute(client, host, returned).json()
    assert evidence(client, host, d, image=True).status_code == 201
    assert error_code(evidence(client, host, d, image=True)) == "EVIDENCE_LIMIT"
    assert evidence(client, host, d, note="Izoh baribir mumkin").status_code == 201


# ------------------------------------------------------------- admin

def test_admin_case_has_everything(client, host, admin, returned):
    d = open_dispute(client, host, returned).json()
    case = client.get(f"{API}/admin/disputes/{d['id']}", headers=admin["headers"]).json()
    assert case["dispute"]["id"] == d["id"]
    assert case["booking"]["status"] == "DISPUTED"
    assert [h["kind"] for h in case["handovers"]] == ["HANDOVER", "RETURN"]
    listed = client.get(f"{API}/admin/disputes", params={"status": "OPEN"}, headers=admin["headers"]).json()
    assert listed["total"] == 1
    assert client.get(f"{API}/admin/disputes", headers=host["headers"]).status_code == 403


def test_admin_list_filters_by_several_statuses(client, host, admin, returned):
    d = open_dispute(client, host, returned).json()

    def total(*statuses):
        params = [("status", s) for s in statuses]
        return client.get(f"{API}/admin/disputes", params=params, headers=admin["headers"]).json()["total"]

    assert (total("OPEN", "UNDER_REVIEW"), total("UNDER_REVIEW")) == (1, 0)
    take(client, admin, d)
    assert (total("OPEN", "UNDER_REVIEW"), total("OPEN")) == (1, 0)
    resolve(client, admin, d, deposit_decision="RETURN")
    assert (total("OPEN", "UNDER_REVIEW"), total("RESOLVED"), total()) == (0, 1, 1)


def test_must_take_before_resolving(client, sms, host, admin, returned):
    d = open_dispute(client, host, returned).json()
    assert error_code(resolve(client, admin, d, deposit_decision="RETURN")) == "DISPUTE_NOT_UNDER_REVIEW"
    assert take(client, admin, d).json()["status"] == "UNDER_REVIEW"
    admin2 = make_user(client, sms, ADMIN2_PHONE, roles=("ADMIN",))
    assert error_code(take(client, admin2, d)) == "DISPUTE_NOT_OPEN"
    assert error_code(resolve(client, admin2, d, deposit_decision="RETURN")) == "DISPUTE_ASSIGNED_TO_OTHER"


def test_resolve_claim_deposit(client, host, admin, renter, returned):
    d = open_dispute(client, host, returned).json()
    take(client, admin, d)
    r = resolve(client, admin, d, deposit_decision="CLAIM", awarded_amount=30_000_000)
    assert r.status_code == 200, r.text
    assert (r.json()["status"], r.json()["awarded_amount"]) == ("RESOLVED", 30_000_000)
    assert booking_row(returned) == ("COMPLETED", "CLAIMED")
    assert [e["action"] for e in r.json()["events"]] == ["OPENED", "TAKEN", "RESOLVED"]
    # Yakunlandi — endi sharh yozish mumkin.
    review = client.post(f"{API}/reviews", json={"booking_id": returned["id"], "rating": 3}, headers=renter["headers"])
    assert review.status_code == 201
    # Hal qilingan nizoga dalil qo'shilmaydi.
    assert error_code(evidence(client, host, d, note="Yana bir narsa")) == "DISPUTE_CLOSED"
    actions = [a for (a,) in sql("SELECT action FROM audit_logs WHERE entity_type = 'dispute' ORDER BY created_at")]
    assert actions == ["dispute.take", "dispute.resolve"]


def test_resolve_refund(client, renter, admin, active):
    d = open_dispute(client, renter, active, category="NOT_AS_DESCRIBED",
                     description="Konsol umuman ishlamadi, host ham tan oldi").json()
    take(client, admin, d)
    r = resolve(client, admin, d, resolution="RENTER_FAVOR", booking_outcome="REFUND_PENDING")
    assert r.status_code == 200, r.text
    assert booking_row(active) == ("REFUND_PENDING", "REQUIRED")  # depozit olinmagan edi


@pytest.mark.parametrize("fields,code", [
    ({}, "DEPOSIT_DECISION_REQUIRED"),
    ({"deposit_decision": "CLAIM"}, "INVALID_AWARDED_AMOUNT"),
    ({"deposit_decision": "CLAIM", "awarded_amount": DEPOSIT + 1}, "INVALID_AWARDED_AMOUNT"),
    ({"deposit_decision": "RETURN", "awarded_amount": 1000}, "INVALID_AWARDED_AMOUNT"),
])
def test_deposit_decision_validation(client, host, admin, returned, fields, code):
    d = open_dispute(client, host, returned).json()
    take(client, admin, d)
    assert error_code(resolve(client, admin, d, **fields)) == code
    assert booking_row(returned) == ("DISPUTED", "DISPUTED")  # hech narsa o'zgarmadi


def test_no_deposit_decision_without_deposit(client, renter, admin, active):
    d = open_dispute(client, renter, active, category="OTHER", description="Boshqa muammo yuzaga keldi").json()
    take(client, admin, d)
    assert error_code(resolve(client, admin, d, deposit_decision="RETURN")) == "NO_DEPOSIT_IN_DISPUTE"


def test_resolve_return_deposit(client, host, admin, returned):
    d = open_dispute(client, host, returned).json()
    take(client, admin, d)
    resolve(client, admin, d, resolution="RENTER_FAVOR", deposit_decision="RETURN")
    assert booking_row(returned) == ("COMPLETED", "RELEASE_PENDING")


def test_db_requires_decision_for_resolved(client, host, returned):
    d = open_dispute(client, host, returned).json()
    with pytest.raises(Exception, match="ck_disputes_resolved_has_decision"):
        sql("UPDATE disputes SET status = 'RESOLVED' WHERE id = %s", d["id"])
