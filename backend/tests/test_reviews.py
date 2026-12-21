"""Sharhlar: kim, qachon, yopiq davr, reyting, moderatsiya."""

import pytest

from tests.conftest import sql
from tests.helpers import API, error_code, make_user
from tests.test_bookings import ADMIN_PHONE, HOST_PHONE, RENTER2_PHONE, RENTER_PHONE, book, publish, seeded  # noqa: F401
from tests.test_handovers import hand_over, pay, return_console
from tests.test_bookings import act


@pytest.fixture
def host(client, sms):
    return make_user(client, sms, HOST_PHONE, roles=("HOST",), first_name="Hasan")


@pytest.fixture
def admin(client, sms):
    return make_user(client, sms, ADMIN_PHONE, roles=("ADMIN",))


@pytest.fixture
def renter(client, sms):
    return make_user(client, sms, RENTER_PHONE, first_name="Rustam")


@pytest.fixture
def listing(client, host, admin):
    return publish(client, host, admin)


def completed(client, renter, listing, start=1, end=2, days_ago=0) -> dict:
    """Yakunlangan bron (holat SQL bilan — to'liq oqim test_full_flow_then_review'da)."""
    b = book(client, renter, listing, start, end).json()
    sql("UPDATE bookings SET status = 'COMPLETED', completed_at = now() - make_interval(days => %s) WHERE id = %s",
        days_ago, b["id"])
    return b


@pytest.fixture
def booking(client, renter, listing):
    return completed(client, renter, listing)


def review(client, user, booking, rating=5, comment="Hammasi zo'r edi"):
    return client.post(f"{API}/reviews", json={"booking_id": booking["id"], "rating": rating, "comment": comment},
                       headers=user["headers"])


def listing_reviews(client, listing):
    return client.get(f"{API}/listings/{listing['id']}/reviews").json()


def for_booking(client, user, booking):
    return client.get(f"{API}/bookings/{booking['id']}/reviews", headers=user["headers"]).json()


# ------------------------------------------------------------- kim va qachon

def test_full_flow_then_review(client, host, renter, listing):
    b = book(client, renter, listing, 1, 2).json()
    pay(client, host, renter, b)
    assert error_code(review(client, renter, b)) == "REVIEW_NOT_ALLOWED"  # hali yakunlanmagan
    hand_over(client, host, b)
    act(client, renter, b["id"], "start")
    return_console(client, renter, b)
    act(client, host, b["id"], "complete")
    assert review(client, renter, b).status_code == 201


@pytest.mark.parametrize("status", ["PENDING_HOST", "CANCELLED", "ACTIVE", "DISPUTED"])
def test_only_completed_bookings(client, renter, listing, status):
    b = book(client, renter, listing, 1, 2).json()
    sql("UPDATE bookings SET status = %s WHERE id = %s", status, b["id"])
    r = review(client, renter, b)
    assert r.status_code == 409 and error_code(r) == "REVIEW_NOT_ALLOWED"


def test_stranger_cannot_review(client, sms, booking):
    stranger = make_user(client, sms, RENTER2_PHONE)
    assert review(client, stranger, booking).status_code == 404


def test_once_per_party(client, renter, booking):
    assert review(client, renter, booking).status_code == 201
    r = review(client, renter, booking, rating=1)
    assert r.status_code == 409 and error_code(r) == "ALREADY_REVIEWED"


def test_window_closes(client, renter, listing):
    b = completed(client, renter, listing, days_ago=15)
    assert error_code(review(client, renter, b)) == "REVIEW_WINDOW_CLOSED"
    assert for_booking(client, renter, b)["can_review"] is False


@pytest.mark.parametrize("rating", [0, 6])
def test_rating_range(client, renter, booking, rating):
    assert review(client, renter, booking, rating=rating).status_code == 422


# ------------------------------------------------------------- yopiq davr

def test_hidden_until_both_reviewed(client, host, renter, listing, booking):
    review(client, renter, booking, rating=4)
    # Host renter'ning bahosini hali ko'rmaydi, ommaga ham ko'rinmaydi.
    assert for_booking(client, host, booking)["theirs"] is None
    assert for_booking(client, renter, booking)["mine"]["published"] is False
    assert listing_reviews(client, listing)["total"] == 0

    review(client, host, booking, rating=5, comment="Ehtiyotkor ijarachi")
    assert for_booking(client, host, booking)["theirs"]["rating"] == 4
    assert for_booking(client, renter, booking)["theirs"]["comment"] == "Ehtiyotkor ijarachi"
    page = listing_reviews(client, listing)
    assert page["total"] == 1 and page["summary"] == {"average": 4.0, "count": 1}


def test_published_when_window_ends(client, renter, listing, booking):
    review(client, renter, booking, rating=3)
    assert listing_reviews(client, listing)["total"] == 0
    sql("UPDATE bookings SET completed_at = now() - interval '15 days' WHERE id = %s", booking["id"])
    page = listing_reviews(client, listing)
    assert page["total"] == 1 and page["summary"]["average"] == 3.0
    assert client.get(f"{API}/listings/{listing['slug']}").json()["rating_count"] == 1


# ------------------------------------------------------------- reyting

def both_review(client, host, renter, booking, rating):
    review(client, renter, booking, rating=rating)
    review(client, host, booking, rating=5)


def test_listing_rating_average_and_catalog(client, sms, host, admin, renter, listing):
    renter2 = make_user(client, sms, RENTER2_PHONE)
    both_review(client, host, renter, completed(client, renter, listing, 1, 2), 5)
    both_review(client, host, renter2, completed(client, renter2, listing, 4, 5), 4)
    other = publish(client, host, admin, title="Boshqa PS4 e'lon")
    both_review(client, host, renter, completed(client, renter, other, 1, 2), 3)

    assert listing_reviews(client, listing)["summary"] == {"average": 4.5, "count": 2}
    cards = client.get(f"{API}/listings", params={"sort": "rating"}).json()["items"]
    assert [(c["id"], c["rating_avg"]) for c in cards] == [(listing["id"], 4.5), (other["id"], 3.0)]
    filtered = client.get(f"{API}/listings", params={"min_rating": 4}).json()["items"]
    assert [c["id"] for c in filtered] == [listing["id"]]


def test_host_reviews_do_not_affect_listing(client, host, renter, listing, booking):
    review(client, renter, booking, rating=5)
    review(client, host, booking, rating=1)  # host renter'ni baholadi
    assert listing_reviews(client, listing)["summary"] == {"average": 5.0, "count": 1}


def test_user_reviews_by_role(client, host, renter, booking):
    review(client, renter, booking, rating=4)
    review(client, host, booking, rating=2, comment="Kech qaytardi")
    as_host = client.get(f"{API}/users/{host['id']}/reviews").json()
    assert as_host["summary"] == {"average": 4.0, "count": 1}
    as_renter = client.get(f"{API}/users/{renter['id']}/reviews", params={"role": "RENTER"}).json()
    assert [r["comment"] for r in as_renter["items"]] == ["Kech qaytardi"]
    assert client.get(f"{API}/users/{renter['id']}/reviews").json()["total"] == 0  # host emas


# ------------------------------------------------------------- moderatsiya

def test_admin_hides_and_restores(client, host, admin, renter, listing, booking):
    both_review(client, host, renter, booking, 1)
    rid = listing_reviews(client, listing)["items"][0]["id"]

    assert client.post(f"{API}/admin/reviews/{rid}/hide", json={"reason": "Haqorat"},
                       headers=renter["headers"]).status_code == 403
    r = client.post(f"{API}/admin/reviews/{rid}/hide", json={"reason": "Haqoratli so'zlar"}, headers=admin["headers"])
    assert r.json()["hidden_reason"] == "Haqoratli so'zlar"
    page = listing_reviews(client, listing)
    assert page["total"] == 0 and page["summary"] == {"average": None, "count": 0}
    assert for_booking(client, host, booking)["theirs"] is None

    client.post(f"{API}/admin/reviews/{rid}/unhide", headers=admin["headers"])
    assert listing_reviews(client, listing)["summary"] == {"average": 1.0, "count": 1}
    actions = [a for (a,) in sql("SELECT action FROM audit_logs WHERE entity_type = 'review' ORDER BY created_at")]
    assert actions == ["review.hide", "review.unhide"]


def test_admin_list_filter(client, host, admin, renter, listing, booking):
    both_review(client, host, renter, booking, 5)
    rid = listing_reviews(client, listing)["items"][0]["id"]
    client.post(f"{API}/admin/reviews/{rid}/hide", json={"reason": "Spam"}, headers=admin["headers"])
    hidden = client.get(f"{API}/admin/reviews", params={"hidden": "true"}, headers=admin["headers"]).json()
    assert [r["id"] for r in hidden["items"]] == [rid]
    assert client.get(f"{API}/admin/reviews", params={"hidden": "false"}, headers=admin["headers"]).json()["total"] == 1


def test_db_rejects_bad_rating():
    with pytest.raises(Exception, match="ck_reviews_rating_range"):
        sql("INSERT INTO reviews (id, booking_id, listing_id, author_id, subject_id, author_role, rating, "
            "created_at, updated_at) VALUES (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), "
            "gen_random_uuid(), gen_random_uuid(), 'RENTER', 9, now(), now())")
