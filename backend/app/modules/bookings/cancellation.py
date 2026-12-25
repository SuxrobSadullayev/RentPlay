"""Bekor qilish siyosati (TZ 9.5): to'lovdan keyin bekor qilinsa, ijarachiga qancha qaytadi?

Siyosat — pog'onalar ro'yxati: "boshlanishiga kamida N kun qolgan bo'lsa — shuncha foiz".

    2+ kun oldin        100%
    1 kun oldin          50%
    boshlanish kunida     0%

Raqamlar sozlamada (`cancellation_policy`), lekin har bir bronga yaratilgan paytdagi NUSXASI yoziladi:
renter qaysi shartga rozi bo'lgan bo'lsa, o'shasi amal qiladi — ertaga siyosat o'zgarsa ham.

Bu fayl bazaga tegmaydi (sof hisob-kitob). Pul yozuvlari — payments/ledger.py, holatlar — service.py.
Pul — butun son (tiyin), foiz — basis point (10000 = 100%): kasr sonlar ishlatilmaydi.
"""

from dataclasses import dataclass
from datetime import date

from app.modules.bookings.models import Booking

FULL = 10_000


@dataclass(frozen=True)
class Split:
    """To'langan summaning taqsimoti: refund + commission + payout == total."""

    refund: int  # ijarachiga qaytadi
    commission: int  # platformada qoladi
    payout: int  # host'ga


def renter_refund_bps(policy: list[dict], start: date, on: date) -> int:
    """Ijarachi `on` kuni bekor qilsa, necha foiz (bps) qaytadi. Pog'onalar kattadan kichikka tartiblangan."""
    days_before = (start - on).days
    for tier in policy:
        if days_before >= tier["days_before"]:
            return tier["refund_bps"]
    return 0  # boshlanish kuni o'tib ketgan


def refund_for(total: int, bps: int) -> int:
    """Butun so'mga yaxlitlash — tepaga, ya'ni ijarachi foydasiga (jami summadan oshmaydi)."""
    raw = -(-total * bps // FULL)
    return min(-(-raw // 100) * 100, total)


def split(booking: Booking, refund: int) -> Split:
    """Qaytarilmagan qismdan platforma komissiyasi ham PROPORSIONAL olinadi: 0% qaytsa — to'liq komissiya,
    100% qaytsa — nol. Shuning uchun komissiya hech qachon bron qilingandagidan oshmaydi."""
    kept = booking.total_amount - refund
    commission = booking.commission_amount * kept // booking.total_amount // 100 * 100 if booking.total_amount else 0
    return Split(refund=refund, commission=commission, payout=kept - commission)
