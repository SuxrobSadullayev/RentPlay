"""To'lovdan keyin bekor qilish (TZ 9.5): siyosat, pul taqsimoti, ledger, avtomatik qaytarish, "kelmadi" nizosi."""

import asyncio
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta

import psycopg
import pytest
from pydantic import ValidationError

from app.core.clock import end_of_day, today
from app.core.config import CancellationTier, Settings, get_settings
from app.core.database import SessionLocal
from app.modules.bookings.cancellation import Split, refund_for, renter_refund_bps, split
from app.modules.bookings.models import Booking
from app.modules.bookings.service import BookingService
from app.modules.notifications.service import send_reminders
from tests.conftest import SYNC_DSN, sql
from tests.helpers import API, error_code, make_user
from tests.test_admin_ops import admin_get, mark_refunded
from tests.test_bookings import (  # noqa: F401
    ADMIN_PHONE,
    HOST_PHONE,
    RENTER2_PHONE,
    RENTER_PHONE,
    act,
    book,
    busy_days,
    expire_now,
    get,
    publish,
    quote,
    seeded,
)
from tests.test_disputes import evidence, open_dispute, resolve, take
from tests.test_handovers import hand_over, paid_booking
from tests.test_payments import cancel as payme_cancel
from tests.test_payments import create as payme_create
from tests.test_payments import perform as payme_perform

DAILY = 15_000_000  # payload() standarti: 150 000 so'm
TOTAL = 3 * DAILY
COMMISSION = TOTAL // 10
POLICY = [{"days_before": 2, "refund_bps": 10_000}, {"days_before": 1, "refund_bps": 5_000},
          {"days_before": 0, "refund_bps": 0}]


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
    return publish(client, host, admin, daily_price=DAILY)


@pytest.fixture
def paid(client, host, renter, listing):
    """paid(start) — `start` kundan keyin boshlanadigan, to'langan 3 kunlik bron."""
    return lambda start=5: paid_booking(client, host, renter, listing, start, start + 2)


def cancel_quote(client, user, b) -> dict:
    r = client.get(f"{API}/bookings/{b['id']}/cancel-quote", headers=user["headers"])
    assert r.status_code == 200, r.text
    return r.json()


def cancel(client, user, b, refund, **body):
    return act(client, user, b["id"], "cancel", expected_refund=refund, **body)


def balances(b) -> dict[str, int]:
    """Ledger qoldiqlari (nol bo'lmaganlari). Yig'indi har doim 0 — har bir yozuv guruhida ham."""
    groups = sql("SELECT sum(amount) FROM ledger_entries GROUP BY entry_group")
    assert all(total == 0 for (total,) in groups)
    rows = sql("SELECT account, sum(amount)::bigint FROM ledger_entries WHERE booking_id = %s GROUP BY account", b["id"])
    return {account: total for account, total in rows if total}


def payment_status(b) -> str:
    return sql("SELECT status FROM payments WHERE booking_id = %s", b["id"])[0][0]


def notes(user) -> list[str]:
    return [t for (t,) in sql("SELECT type FROM notifications WHERE user_id = %s ORDER BY created_at", user["id"])]


def last_note(user) -> tuple[str, str]:
    return sql("SELECT type, body FROM notifications WHERE user_id = %s ORDER BY created_at DESC LIMIT 1", user["id"])[0]


def remind() -> int:
    async def run():
        async with SessionLocal() as db:
            return await send_reminders(db)

    return asyncio.run(run())


def tick() -> int:
    async def run():
        async with SessionLocal() as db:
            return await BookingService(db).expire_all()

    return asyncio.run(run())


# ================================================================ sof hisob-kitob

@pytest.mark.parametrize("days_before, bps", [(30, 10_000), (2, 10_000), (1, 5_000), (0, 0), (-1, 0)])
def test_policy_tiers(days_before, bps):
    start = date(2027, 1, 10)
    assert renter_refund_bps(POLICY, start, start - timedelta(days=days_before)) == bps


@pytest.mark.parametrize("total, bps, refund", [
    (45_000_000, 5_000, 22_500_000),
    (15_000_100, 5_000, 7_500_100),  # 75 000.5 so'm → butun so'mga, ijarachi foydasiga
    (100, 5_000, 100),
    (33_333_300, 3_333, 11_110_000),
    (45_000_000, 10_000, 45_000_000),
    (45_000_000, 0, 0),
])
def test_refund_is_rounded_to_whole_sum_for_the_renter(total, bps, refund):
    assert refund_for(total, bps) == refund
    assert refund % 100 == 0 and refund <= total


@pytest.mark.parametrize("refund", [0, 100, 7_777_700, 22_500_000, 47_999_900, 48_000_000])
def test_split_adds_up(refund):
    """Yetkazib berish puli komissiyasiz: 450 000 ijara + 30 000 yetkazish, komissiya 45 000."""
    b = Booking(total_amount=48_000_000, commission_amount=4_500_000, host_payout_amount=43_500_000)
    s = split(b, refund)
    assert s.refund + s.commission + s.payout == 48_000_000
    assert 0 <= s.commission <= 4_500_000 and s.commission % 100 == 0 and s.payout >= 0
    if refund == 0:
        assert s == Split(refund=0, commission=4_500_000, payout=43_500_000)
    if refund == 48_000_000:
        assert s == Split(refund=refund, commission=0, payout=0)


@pytest.mark.parametrize("tiers", [
    [],
    [(2, 10_000), (1, 5_000)],  # 0-kun yo'q
    [(1, 5_000), (2, 10_000), (0, 0)],  # tartib
    [(1, 5_000), (1, 4_000), (0, 0)],  # takror
    [(2, 5_000), (1, 10_000), (0, 0)],  # kech bekor qilgan ko'proq olyapti
    [(0, 10_001)],
])
def test_broken_policy_setting_is_refused(tiers):
    with pytest.raises(ValidationError):
        Settings(_env_file=None, cancellation_policy=[{"days_before": d, "refund_bps": r} for d, r in tiers])


# ================================================================ ijarachi bekor qiladi

def test_policy_is_shown_before_booking_and_on_it(client, renter, listing):
    start = today() + timedelta(days=5)
    expected = [{**t, "last_day": str(start - timedelta(days=t["days_before"]))} for t in POLICY]
    assert quote(client, listing, 5, 7).json()["cancellation_policy"] == expected
    assert book(client, renter, listing, 5, 7).json()["cancellation_policy"] == expected


def test_early_cancel_returns_everything(client, host, renter, admin, paid):
    b = paid(2)
    q = cancel_quote(client, renter, b)
    assert q == {"paid": True, "refund_bps": 10_000, "refund_amount": TOTAL, "kept_amount": 0,
                 "host_payout_amount": None, "reason_required": False}
    r = cancel(client, renter, b, TOTAL)
    assert r.status_code == 200, r.text
    out = r.json()
    assert (out["status"], out["refund_amount"], out["cancelled_by"]) == ("REFUND_PENDING", TOTAL, "RENTER")
    assert out["expires_at"] is None and out["contacts"] is None
    assert busy_days() == 0  # kunlar darhol bo'shaydi — pul qaytishini kutmaydi
    assert balances(b) == {"PROVIDER_CLEARING": TOTAL, "REFUND_PAYABLE": -TOTAL}  # host'ga qarz qolmadi
    assert payment_status(b) == "REFUND_PENDING"
    assert notes(host)[-1] == "booking.CANCELLED_BY_RENTER"
    assert not any("DISPUTE" in n for n in notes(renter))  # o'zi bekor qildi; "nizo qarori" degan xabar yolg'on bo'lardi
    assert notes(admin)[-1] == "admin.refund_pending"


def test_day_before_returns_half_and_the_rest_goes_to_the_host(client, host, renter, admin, paid):
    b = paid(1)
    half = TOTAL // 2
    assert cancel_quote(client, renter, b)["kept_amount"] == half
    out = cancel(client, renter, b, half, reason="Rejam o'zgardi").json()
    assert (out["status"], out["refund_amount"], out["cancel_reason"]) == ("REFUND_PENDING", half, "Rejam o'zgardi")
    assert out["host_final_payout_amount"] is None  # host'ning pulini ijarachi ko'rmaydi
    host_part = half - half // 10
    assert get(client, host, b["id"]).json()["host_final_payout_amount"] == host_part
    assert balances(b) == {"PROVIDER_CLEARING": TOTAL, "REFUND_PAYABLE": -half, "HOST_PAYABLE": -host_part,
                           "PLATFORM_REVENUE": -(half // 10)}

    r = mark_refunded(client, admin, b)
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "REFUNDED"
    assert payment_status(b) == "PARTIALLY_REFUNDED"
    assert balances(b) == {"PROVIDER_CLEARING": half, "HOST_PAYABLE": -host_part, "PLATFORM_REVENUE": -(half // 10)}
    assert sql("SELECT (data->>'amount')::bigint FROM audit_logs WHERE action = 'booking.mark_refunded'") == [(half,)]
    d = admin_get(client, admin, "/dashboard").json()
    assert (d["gmv"], d["commission"], d["refunds"]) == (half, half // 10, half)
    assert error_code(mark_refunded(client, admin, b)) == "NOT_REFUND_PENDING"


def test_start_day_cancel_returns_nothing(client, host, renter, admin, paid):
    b = paid(0)
    assert cancel_quote(client, renter, b)["refund_amount"] == 0
    out = cancel(client, renter, b, 0).json()
    assert (out["status"], out["refund_amount"]) == ("CANCELLED", 0)
    assert balances(b) == {"PROVIDER_CLEARING": TOTAL, "HOST_PAYABLE": -(TOTAL - COMMISSION),
                           "PLATFORM_REVENUE": -COMMISSION}
    assert get(client, host, b["id"]).json()["host_final_payout_amount"] == TOTAL - COMMISSION
    assert payment_status(b) == "SUCCESS"
    assert busy_days() == 0
    assert "admin.refund_pending" not in notes(admin)
    assert error_code(mark_refunded(client, admin, b)) == "NOT_REFUND_PENDING"


def test_policy_of_the_booking_is_a_snapshot(client, renter, paid, monkeypatch):
    b = paid(1)
    monkeypatch.setattr(get_settings(), "cancellation_policy", [CancellationTier(days_before=0, refund_bps=0)])
    assert cancel_quote(client, renter, b)["refund_bps"] == 5_000


def test_user_must_confirm_the_exact_refund(client, renter, paid):
    b = paid(1)
    assert error_code(act(client, renter, b["id"], "cancel")) == "EXPECTED_REFUND_REQUIRED"
    r = cancel(client, renter, b, TOTAL)  # kecha 100% edi, yarim tunda 50% bo'ldi
    assert r.status_code == 409 and error_code(r) == "REFUND_CHANGED"
    assert get(client, renter, b["id"]).json()["status"] == "PAID"
    assert balances(b)["HOST_PAYABLE"] == -(TOTAL - COMMISSION)


def test_unpaid_cancel_is_still_free_and_needs_no_body(client, renter, listing):
    b = book(client, renter, listing, 1, 3).json()
    assert cancel_quote(client, renter, b)["paid"] is False
    out = act(client, renter, b["id"], "cancel").json()
    assert (out["status"], out["refund_amount"]) == ("CANCELLED", None)


def test_dates_can_be_booked_again_after_a_paid_cancel(client, sms, renter, listing, paid):
    b = paid(5)
    cancel(client, renter, b, TOTAL)
    other = make_user(client, sms, RENTER2_PHONE)
    assert book(client, other, listing, 5, 7).status_code == 201


def test_cannot_cancel_twice_or_after_handover(client, host, renter, paid):
    b = paid(1)
    hand_over(client, host, b)
    for user in (renter, host):
        r = cancel(client, user, b, TOTAL, reason="Fikrimdan qaytdim")
        assert r.status_code == 409 and error_code(r) == "BOOKING_STATUS_CONFLICT"
    assert get(client, renter, b["id"]).json()["expires_at"] is None  # topshirish muddati endi ishlamaydi


def test_second_cancel_changes_nothing(client, renter, paid):
    b = paid(5)
    assert cancel(client, renter, b, TOTAL).status_code == 200
    before = balances(b)
    assert cancel(client, renter, b, TOTAL).status_code == 409
    assert balances(b) == before


def test_strangers_see_nothing(client, sms, paid):
    b = paid(5)
    stranger = make_user(client, sms, RENTER2_PHONE)
    assert cancel(client, stranger, b, TOTAL).status_code == 404
    r = client.get(f"{API}/bookings/{b['id']}/cancel-quote", headers=stranger["headers"])
    assert r.status_code == 404


# ================================================================ host bekor qiladi

def test_host_cancel_always_returns_everything(client, host, renter, paid):
    b = paid(0)  # hatto boshlanish kunida ham
    q = cancel_quote(client, host, b)
    assert (q["refund_amount"], q["host_payout_amount"], q["reason_required"]) == (TOTAL, 0, True)
    assert error_code(cancel(client, host, b, TOTAL)) == "REASON_REQUIRED"
    out = cancel(client, host, b, TOTAL, reason="Konsol buzilib qoldi").json()
    assert (out["status"], out["cancelled_by"], out["host_final_payout_amount"]) == ("REFUND_PENDING", "HOST", 0)
    assert balances(b) == {"PROVIDER_CLEARING": TOTAL, "REFUND_PAYABLE": -TOTAL}
    assert notes(renter)[-1] == "booking.CANCELLED_BY_HOST"


# ================================================================ topshirilmadi — avtomatik

def test_paid_booking_has_a_handover_deadline(client, renter, paid):
    b = paid(3)
    deadline = datetime.fromisoformat(get(client, renter, b["id"]).json()["expires_at"])
    assert deadline == end_of_day(today() + timedelta(days=3))


def test_payment_after_midnight_still_leaves_time_to_hand_over(client, host, renter, listing):
    """Renter to'lovni boshlanish kuni tugashidan oldin ochib, yarim tundan keyin yakunladi."""
    b = book(client, renter, listing, 1, 3).json()
    act(client, host, b["id"], "approve")
    act(client, renter, b["id"], "pay")
    assert "result" in payme_create(client, b, amount=TOTAL)
    sql("UPDATE bookings SET start_date = start_date - 2, end_date = end_date - 2, expires_at = now() WHERE id = %s",
        b["id"])
    assert "result" in payme_perform(client)
    out = get(client, renter, b["id"]).json()
    assert out["status"] == "PAID"
    assert datetime.fromisoformat(out["expires_at"]) == end_of_day(today())
    assert remind() == 2  # muddat bugun tugaydi — boshlanish kuni kecha bo'lsa ham ikkalasi ogohlantiriladi
    assert notes(host)[-1] == "reminder.handover_host" and notes(renter)[-1] == "reminder.handover_renter"


def test_payment_for_a_finished_rental_is_refused(client, host, renter, listing):
    """To'lov ochilgan, lekin ijara kunlari o'tib ketgandan keyin yakunlanmoqda — pul yechilmaydi."""
    b = book(client, renter, listing, 1, 3).json()
    act(client, host, b["id"], "approve")
    act(client, renter, b["id"], "pay")
    assert "result" in payme_create(client, b, amount=TOTAL)
    sql("UPDATE bookings SET start_date = start_date - 4, end_date = end_date - 4 WHERE id = %s", b["id"])
    assert payme_perform(client)["error"]["code"] == -31008
    assert get(client, renter, b["id"]).json()["status"] == "AWAITING_PAYMENT"
    assert balances(b) == {} and payment_status(b) == "PENDING"


def test_one_broken_booking_does_not_block_the_others(client, host, renter, listing, paid):
    broken = paid(0)
    fine = paid(5)
    sql("UPDATE payments SET status = 'FAILED' WHERE booking_id = %s", broken["id"])  # kodda bunday yo'l yo'q
    expire_now(broken["id"])
    expire_now(fine["id"])
    assert tick() == 1
    assert get(client, renter, fine["id"]).json()["status"] == "REFUND_PENDING"
    assert get(client, renter, broken["id"]).json()["status"] == "PAID"  # o'zi ham ochiladi, 409 emas


def test_booking_does_not_wait_for_notifications(client, renter, listing):
    """Bildirishnoma yozish foydalanuvchi qatorini KEY SHARE bilan ushlaydi (FK). Bron yaratish uni kutsa, cron
    bilan o'zaro qulflanib qolishi mumkin edi."""
    with psycopg.connect(SYNC_DSN) as conn, ThreadPoolExecutor(1) as pool:
        conn.execute("SELECT 1 FROM users WHERE id = %s FOR KEY SHARE", (renter["id"],))
        try:
            assert pool.submit(book, client, renter, listing).result(timeout=10).status_code == 201
        finally:
            conn.rollback()


@pytest.mark.parametrize("trigger", ["cron", "read"])
def test_not_handed_over_returns_everything(client, host, renter, admin, paid, trigger):
    b = paid(0)
    expire_now(b["id"])
    if trigger == "cron":
        assert tick() == 1
        assert tick() == 0
    out = get(client, renter, b["id"]).json()
    assert (out["status"], out["refund_amount"], out["cancelled_by"]) == ("REFUND_PENDING", TOTAL, "SYSTEM")
    assert balances(b) == {"PROVIDER_CLEARING": TOTAL, "REFUND_PAYABLE": -TOTAL}
    assert busy_days() == 0
    assert notes(renter)[-1] == "booking.NOT_HANDED_OVER_RENTER"
    assert notes(host)[-1] == "booking.NOT_HANDED_OVER_HOST"
    assert notes(admin).count("admin.refund_pending") == 1


def test_actions_after_the_deadline_close_the_booking(client, host, renter, paid):
    """Muddatdan keyin ijarachi "bekor qilish"ni bossa ham 0% emas, to'liq qaytadi; host "kelmadi" deya olmaydi."""
    b = paid(0)
    expire_now(b["id"])
    r = open_dispute(client, host, b, category="RENTER_NO_SHOW", description="Ijarachi kelmadi, kutdim")
    assert r.status_code == 409 and error_code(r) == "HANDOVER_OVERDUE"
    assert get(client, renter, b["id"]).json()["refund_amount"] == TOTAL
    assert hand_over(client, host, b).status_code == 409


def test_deadline_before_it_passes_does_nothing(client, renter, paid):
    b = paid(0)
    assert tick() == 0
    assert get(client, renter, b["id"]).json()["status"] == "PAID"


def test_handover_day_reminders(client, host, renter, paid):
    paid(0)
    assert (remind(), remind()) == (2, 0)
    assert notes(host)[-1] == "reminder.handover_host" and notes(renter)[-1] == "reminder.handover_renter"


# ================================================================ pulni Payme orqali qaytarish

def test_payme_refund_of_a_paid_booking_warns_the_host(client, host, renter, paid):
    b = paid(5)
    assert payme_cancel(client, f"tx-{b['id']}")["result"]["state"] == -2
    assert last_note(host)[0] == "booking.PAYME_REFUND_HOST"  # aks holda oxirgi xabar "topshirishga tayyorlaning"
    assert last_note(renter)[0] == "booking.REFUNDED" and "450 000 so'm" in last_note(renter)[1]


def test_admin_can_refund_a_full_refund_in_payme(client, renter, paid):
    b = paid(5)
    cancel(client, renter, b, TOTAL)
    r = payme_cancel(client, f"tx-{b['id']}")
    assert r["result"]["state"] == -2
    assert get(client, renter, b["id"]).json()["status"] == "REFUNDED"
    assert balances(b) == {}
    assert payment_status(b) == "REFUNDED"
    assert payme_cancel(client, f"tx-{b['id']}") == r  # takroriy so'rov — o'sha javob


def test_payme_cannot_return_more_than_decided(client, renter, paid):
    """Payme faqat to'liq summani qaytaradi — 50% qarorda bu ijarachiga ortiqcha pul bo'lardi."""
    b = paid(1)
    cancel(client, renter, b, TOTAL // 2)
    assert payme_cancel(client, f"tx-{b['id']}")["error"]["code"] == -31007
    assert get(client, renter, b["id"]).json()["status"] == "REFUND_PENDING"


def test_no_second_refund_through_payme(client, renter, admin, paid):
    b = paid(5)
    cancel(client, renter, b, TOTAL)
    mark_refunded(client, admin, b)
    assert payme_cancel(client, f"tx-{b['id']}")["error"]["code"] == -31007
    assert balances(b) == {}


# ================================================================ "ijarachi kelmadi"

NO_SHOW = {"category": "RENTER_NO_SHOW", "description": "Kelishilgan joyda ikki soat kutdim, kelmadi"}


def test_only_host_reports_no_show_from_the_start_day(client, host, renter, paid):
    b = paid(1)
    assert error_code(open_dispute(client, host, b, **NO_SHOW)) == "RENTAL_NOT_STARTED"
    assert error_code(open_dispute(client, renter, b, **NO_SHOW)) == "DISPUTE_NOT_ALLOWED"
    assert error_code(open_dispute(client, host, b, category="OTHER")) == "CATEGORY_NOT_ALLOWED"


def test_no_show_dispute_stops_the_automatic_refund(client, host, renter, paid):
    b = paid(0)
    assert error_code(open_dispute(client, host, b, **NO_SHOW, claimed_amount=100)) == "CLAIM_NOT_ALLOWED"
    d = open_dispute(client, host, b, **NO_SHOW)
    assert d.status_code == 201, d.text
    out = get(client, renter, b["id"]).json()
    assert (out["status"], out["expires_at"]) == ("DISPUTED", None)
    assert tick() == 0
    assert evidence(client, renter, d.json(), note="Men keldim, host telefonni ko'tarmadi").status_code == 201
    assert error_code(cancel(client, renter, b, 0)) == "BOOKING_STATUS_CONFLICT"


@pytest.fixture
def no_show(client, host, admin, paid):
    b = paid(0)
    d = open_dispute(client, host, b, **NO_SHOW).json()
    take(client, admin, d)
    return b, d


def test_no_show_confirmed_money_goes_to_the_host(client, host, renter, admin, no_show):
    b, d = no_show
    assert error_code(resolve(client, admin, d)) == "OUTCOME_NOT_ALLOWED"  # COMPLETED: ijara bo'lmagan
    assert error_code(resolve(client, admin, d, booking_outcome="CANCELLED", refund_amount=100)) \
        == "INVALID_REFUND_AMOUNT"
    r = resolve(client, admin, d, booking_outcome="CANCELLED")
    assert r.status_code == 200, r.text
    out = get(client, host, b["id"]).json()
    assert (out["status"], out["refund_amount"], out["cancelled_by"]) == ("CANCELLED", 0, "SYSTEM")
    assert out["host_final_payout_amount"] == TOTAL - COMMISSION
    assert balances(b)["HOST_PAYABLE"] == -(TOTAL - COMMISSION)
    assert busy_days() == 0
    assert notes(renter)[-1] == "booking.NO_SHOW_RENTER" and notes(host)[-1] == "booking.NO_SHOW_HOST"


def test_no_show_rejected_renter_gets_everything_back(client, host, renter, admin, no_show):
    b, d = no_show
    assert resolve(client, admin, d, resolution="RENTER_FAVOR", booking_outcome="REFUND_PENDING").status_code == 200
    assert get(client, renter, b["id"]).json()["refund_amount"] == TOTAL
    assert balances(b) == {"PROVIDER_CLEARING": TOTAL, "REFUND_PAYABLE": -TOTAL}
    assert last_note(renter)[0] == "booking.DISPUTE_REFUND_RENTER"
    assert last_note(host)[0] == "booking.DISPUTE_REFUND_HOST"  # to'lov kimga o'tgani host uchun ham muhim


def test_admin_can_split_the_money(client, host, renter, admin, no_show):
    b, d = no_show
    assert error_code(resolve(client, admin, d, booking_outcome="REFUND_PENDING", refund_amount=TOTAL + 100)) \
        == "INVALID_REFUND_AMOUNT"
    part = 10_000_000
    assert resolve(client, admin, d, booking_outcome="REFUND_PENDING", refund_amount=part + 1).status_code == 422  # tiyin
    r = resolve(client, admin, d, resolution="PARTIAL", booking_outcome="REFUND_PENDING", refund_amount=part)
    assert r.status_code == 200, r.text
    kept = TOTAL - part
    assert balances(b) == {"PROVIDER_CLEARING": TOTAL, "REFUND_PAYABLE": -part, "HOST_PAYABLE": -(kept - kept // 10),
                           "PLATFORM_REVENUE": -(kept // 10)}
    assert sql("SELECT (data->>'refund_amount')::bigint FROM audit_logs WHERE action = 'dispute.resolve'") == [(part,)]
    # Xabarda aniq summa: "pul qaytariladi" degan so'z to'liq qaytadigandek eshitilmasin.
    assert "100 000 so'm" in last_note(renter)[1] and "100 000 so'm" in last_note(host)[1]
    assert mark_refunded(client, admin, b).status_code == 200
    assert last_note(renter) == ("booking.REFUNDED", last_note(renter)[1]) and "100 000 so'm" in last_note(renter)[1]


def test_host_is_not_stuck_after_filling_in_the_handover(client, host, renter, admin, paid):
    """Dalolatnoma bor, lekin ijarachi kelmadi yoki tasdiqlamadi: bron muddatsiz qotib qolmasin."""
    b = paid(1)
    hand_over(client, host, b)  # bir kun oldin ham mumkin
    assert error_code(open_dispute(client, host, b, **NO_SHOW)) == "RENTAL_NOT_STARTED"
    sql("UPDATE bookings SET start_date = start_date - 1, end_date = end_date - 1 WHERE id = %s", b["id"])
    assert error_code(open_dispute(client, host, b, category="NOT_RETURNED", description="Konsolni qaytarmayapti")) \
        == "RENTAL_NOT_OVER"
    d = open_dispute(client, host, b, **NO_SHOW).json()
    take(client, admin, d)
    assert resolve(client, admin, d, booking_outcome="CANCELLED").status_code == 200
    assert balances(b)["HOST_PAYABLE"] == -(TOTAL - COMMISSION)
    assert busy_days() == 0


def test_host_can_report_a_console_taken_without_confirmation(client, host, paid):
    b = paid(0)
    hand_over(client, host, b)
    sql("UPDATE bookings SET start_date = start_date - 5, end_date = end_date - 5 WHERE id = %s", b["id"])
    r = open_dispute(client, host, b, category="NOT_RETURNED", description="Konsolni qaytarmayapti, tasdiqlamagan ham")
    assert r.status_code == 201


def test_other_disputes_cannot_end_as_cancelled(client, host, renter, admin, paid):
    b = paid(0)
    hand_over(client, host, b)
    act(client, renter, b["id"], "start")
    d = open_dispute(client, renter, b, category="NOT_AS_DESCRIBED", description="Konsol umuman yoqilmadi").json()
    take(client, admin, d)
    assert error_code(resolve(client, admin, d, booking_outcome="CANCELLED")) == "OUTCOME_NOT_ALLOWED"


def test_long_texts_do_not_break_the_history(client, host, renter, admin, paid):
    """Nizo matni 2000 belgigacha, bron tarixi izohi esa 500 — ortig'i kesiladi, 500 xato chiqmaydi."""
    b = paid(0)
    d = open_dispute(client, host, b, category="RENTER_NO_SHOW", description="a" * 2000)
    assert d.status_code == 201
    take(client, admin, d.json())
    assert resolve(client, admin, d.json(), booking_outcome="CANCELLED", decision="b" * 2000).status_code == 200
    assert max(len(n) for (n,) in sql("SELECT note FROM booking_events WHERE note IS NOT NULL")) == 500
