"""Payme Merchant API (TZ 10): Payme bizning serverimizga yuboradigan so'rovlarni qayta ishlash.

Oqim (TZ 10.1):
  1. Renter "To'lash" → biz checkout URL beramiz (`checkout_url`).
  2. Renter Payme sahifasida karta kiritadi. Payme bizga ketma-ket so'rov yuboradi:
       CheckPerformTransaction → "bu bronni shu summaga to'lash mumkinmi?"
       CreateTransaction       → "tranzaksiya ochdim" (pul hali yechilmagan)  state = 1
       PerformTransaction      → "pul yechildi"                               state = 2 → bron PAID
     Bekor bo'lsa: CancelTransaction → state = -1 (yechilmasdan) yoki -2 (yechilgandan keyin, qaytarish).
  3. Frontend'dagi "muvaffaqiyatli" sahifasi DALIL EMAS (TZ 10.3) — bron faqat
     PerformTransaction kelganda PAID bo'ladi.

Xavfsizlik va ishonchlilik:
  - Har so'rovda Basic Auth: "Paycom:<kalit>". Kalit faqat bizda va Payme'da.
    Taqqoslash `secrets.compare_digest` bilan (vaqtga qarab kalitni taxmin qilib bo'lmasin).
  - Idempotency (TZ 10.3): Payme javob olmasa, so'rovni QAYTA yuboradi. Har bir metod
    takroriy chaqiruvda xuddi birinchi javobni qaytaradi va ikkinchi marta hech narsa qilmaydi
    (ikki marta PAID, ikki marta daftarga yozish yo'q).
  - Bron qatori qulflanadi: bir bron bo'yicha parallel so'rovlar navbat bilan bajariladi.
  - Javob har doim HTTP 200 + JSON-RPC (Payme protokoli shuni talab qiladi), xato `error` ichida.
"""

import base64
import binascii
import secrets
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.clock import today
from app.core.config import get_settings
from app.modules.bookings.models import Booking, BookingStatus
from app.modules.bookings.service import BookingService
from app.modules.payments import ledger
from app.modules.payments.models import Payment, PaymentEvent, PaymentStatus, Provider

TRANSACTION_TIMEOUT_MS = 12 * 60 * 60 * 1000  # Payme qoidasi: ochilgan tranzaksiya 12 soat yashaydi

# Payme tranzaksiya holatlari
CREATED, PERFORMED, CANCELLED, CANCELLED_AFTER_PERFORM = 1, 2, -1, -2
REASON_TIMEOUT = 4


def is_refundable(booking: Booking) -> bool:
    """Payme pulni qaytara oladimi (state 2 → -2)? Payme faqat TO'LIQ summani qaytaradi.

    PAID — konsol hali topshirilmagan (READY_FOR_HANDOVER'da host uni allaqachon bergan — mumkin emas).
    REFUND_PENDING — bizda to'liq qaytarishga qaror qilingan: admin buni Payme kabinetidan bajaryapti.
    Qisman qaytarishda (50%) Payme orqali bekor qilish rad etiladi — u ijarachiga ortiqcha pul bergan bo'lardi.
    """
    if booking.status == BookingStatus.REFUND_PENDING:
        return booking.refund_amount == booking.total_amount
    return booking.status == BookingStatus.PAID


def now_ms() -> int:
    return int(datetime.now(UTC).timestamp() * 1000)


def checkout_url(booking: Booking) -> str:
    """Payme to'lov sahifasi manzili: parametrlar base64 bilan kodlanadi (Payme formati)."""
    s = get_settings()
    params = (f"m={s.payme_merchant_id};ac.booking_id={booking.id};a={booking.total_amount};"
              f"l=uz;c={s.frontend_url}/bookings/{booking.id}")
    return f"{s.payme_checkout_url}/{base64.b64encode(params.encode()).decode()}"


class PaymeError(Exception):
    """Payme kutadigan xato: kod va uch tilda xabar."""

    def __init__(self, code: int, uz: str, ru: str, en: str, data: str | None = None):
        self.code, self.data = code, data
        self.message = {"uz": uz, "ru": ru, "en": en}


def _auth_error() -> PaymeError:
    return PaymeError(-32504, "Ruxsat yo'q", "Недостаточно привилегий", "Insufficient privileges")


def _not_found() -> PaymeError:
    return PaymeError(-31003, "Tranzaksiya topilmadi", "Транзакция не найдена", "Transaction not found")


def _cannot_perform() -> PaymeError:
    return PaymeError(-31008, "Amalni bajarib bo'lmaydi", "Невозможно выполнить операцию",
                      "Unable to perform operation")


def _wrong_amount() -> PaymeError:
    return PaymeError(-31001, "Summa noto'g'ri", "Неверная сумма", "Incorrect amount")


def _booking_error(code: int, uz: str, ru: str, en: str) -> PaymeError:
    # -31050..-31099: "hisob" (bizda — bron) bilan bog'liq xatolar. `data` — qaysi maydon.
    return PaymeError(code, uz, ru, en, data="booking_id")


def check_auth(header: str | None) -> bool:
    key = get_settings().payme_key
    if not key or not header or not header.startswith("Basic "):
        return False
    try:
        decoded = base64.b64decode(header[6:], validate=True).decode()
    except (binascii.Error, UnicodeDecodeError):
        return False
    return secrets.compare_digest(decoded.encode(), f"Paycom:{key}".encode())


@dataclass
class PaymeRequest:
    method: str
    params: dict[str, Any]
    id: Any


class PaymeService:
    def __init__(self, session: AsyncSession):
        self.db = session
        self.bookings = BookingService(session)

    async def handle(self, raw: Any, authorized: bool, ip: str | None) -> dict[str, Any]:
        """Bitta so'rov → bitta javob. Har qanday holatda payment_events'ga yoziladi."""
        request_id = raw.get("id") if isinstance(raw, dict) else None
        method = raw.get("method", "") if isinstance(raw, dict) else ""
        params = raw.get("params") if isinstance(raw, dict) else None
        try:
            if not authorized:
                raise _auth_error()
            if not isinstance(params, dict) or not method:
                raise PaymeError(-32600, "So'rov noto'g'ri", "Неверный запрос", "Invalid request")
            handler = self.METHODS.get(method)
            if handler is None:
                raise PaymeError(-32601, "Metod topilmadi", "Метод не найден", "Method not found", data=method)
            result = await handler(self, params)
            response = {"id": request_id, "result": result}
            await self.db.flush()
        except PaymeError as e:
            # Xato: shu so'rov qilgan barcha o'zgarishlar bekor qilinadi, faqat log yoziladi.
            # (Istisno: muddati o'tgan tranzaksiyani bekor qilish — u xatodan oldin commit qilingan.)
            await self.db.rollback()
            error: dict[str, Any] = {"code": e.code, "message": e.message}
            if e.data:
                error["data"] = e.data
            response = {"id": request_id, "error": error}

        self.db.add(PaymentEvent(
            provider=Provider.PAYME, method=str(method)[:64],
            provider_transaction_id=str(params.get("id"))[:64] if isinstance(params, dict) and params.get("id") else None,
            request=raw if isinstance(raw, dict) else {"raw": str(raw)[:1000]},
            response=response, ip_address=ip,
        ))
        await self.db.commit()
        return response

    # ------------------------------------------------------------ metodlar

    async def check_perform(self, params: dict) -> dict:
        booking = await self._payable_booking(params)
        self._check_amount(booking, params)
        return {"allow": True}

    async def create_transaction(self, params: dict) -> dict:
        payme_id = self._payme_id(params)
        existing = await self._payment(payme_id)
        if existing is not None:
            # Takroriy so'rov (idempotency): yangisini ochmaymiz, holatni qaytaramiz.
            if existing.provider_state != CREATED:
                raise _cannot_perform()
            if await self._expire_if_timed_out(existing):
                raise _cannot_perform()
            return self._create_result(existing)

        booking = await self._payable_booking(params)
        self._check_amount(booking, params)
        # Bitta bronda bir vaqtda faqat bitta ochiq tranzaksiya (ikki marta yechilmasin).
        busy = await self.db.scalar(select(Payment.id).where(
            Payment.booking_id == booking.id, Payment.status == PaymentStatus.PENDING).limit(1))
        if busy:
            raise _booking_error(-31099, "Bron bo'yicha boshqa to'lov jarayonda",
                                 "По брони уже идёт другая оплата", "Another payment is in progress")

        payment = Payment(
            booking_id=booking.id, provider=Provider.PAYME, provider_transaction_id=payme_id,
            amount=booking.total_amount, status=PaymentStatus.PENDING, provider_state=CREATED,
            provider_time=int(params.get("time") or 0), create_time=now_ms(),
        )
        self.db.add(payment)
        try:
            await self.db.flush()
        except IntegrityError:
            # Xuddi shu Payme ID bilan parallel so'rov bizdan oldin yozib ulgurdi.
            raise _cannot_perform()
        return self._create_result(payment)

    async def perform_transaction(self, params: dict) -> dict:
        payment = await self._payment(self._payme_id(params), lock_booking=True)
        if payment is None:
            raise _not_found()
        if payment.provider_state == PERFORMED:
            return self._perform_result(payment)  # takroriy so'rov — ikkinchi marta bajarilmaydi
        if payment.provider_state != CREATED or await self._expire_if_timed_out(payment):
            raise _cannot_perform()

        booking = await self.bookings.lock_for_payment(payment.booking_id)
        if booking is None or booking.status != BookingStatus.AWAITING_PAYMENT:
            raise _cannot_perform()
        if today() > booking.end_date:  # ijara kunlari o'tib ketgan — bo'lmaydigan ijara uchun pul yechilmasin
            raise _cannot_perform()

        payment.provider_state = PERFORMED
        payment.status = PaymentStatus.SUCCESS
        payment.perform_time = now_ms()
        await self.bookings.mark_paid(booking)
        ledger.record_payment(self.db, booking, payment)
        return self._perform_result(payment)

    async def cancel_transaction(self, params: dict) -> dict:
        payment = await self._payment(self._payme_id(params), lock_booking=True)
        if payment is None:
            raise _not_found()
        reason = params.get("reason")
        if payment.provider_state in (CANCELLED, CANCELLED_AFTER_PERFORM):
            return self._cancel_result(payment)  # allaqachon bekor qilingan — o'sha javob

        if payment.provider_state == CREATED:
            # Pul yechilmagan: shunchaki yopamiz. Bron AWAITING_PAYMENT'da qoladi —
            # muddati tugamagan bo'lsa, renter qayta to'lashi mumkin.
            self._cancel(payment, CANCELLED, PaymentStatus.CANCELLED, reason)
            return self._cancel_result(payment)

        # PERFORMED: pulni qaytarish. Konsol topshirilgan yoki qisman qaytariladigan bo'lsa — mumkin emas (-31007).
        booking = await self.bookings.lock_for_payment(payment.booking_id)
        if booking is None or not is_refundable(booking):
            raise PaymeError(-31007, "Buyurtma bajarilgan, bekor qilib bo'lmaydi",
                             "Заказ выполнен. Невозможно отменить транзакцию",
                             "Order completed. Unable to cancel transaction")
        if booking.status == BookingStatus.REFUND_PENDING:
            await ledger.settle_refund(self.db, booking, "Payme: pul qaytarildi")
        else:
            ledger.reverse_payment(self.db, booking, payment, "Payme: pul qaytarildi")
        self._cancel(payment, CANCELLED_AFTER_PERFORM, PaymentStatus.REFUNDED, reason)
        await self.bookings.mark_refunded(booking)
        return self._cancel_result(payment)

    async def check_transaction(self, params: dict) -> dict:
        payment = await self._payment(self._payme_id(params))
        if payment is None:
            raise _not_found()
        return {
            "create_time": payment.create_time, "perform_time": payment.perform_time or 0,
            "cancel_time": payment.cancel_time or 0, "transaction": str(payment.id),
            "state": payment.provider_state, "reason": payment.cancel_reason,
        }

    async def get_statement(self, params: dict) -> dict:
        start, end = int(params.get("from", 0)), int(params.get("to", 0))
        rows = await self.db.scalars(
            select(Payment).where(Payment.provider == Provider.PAYME,
                                  Payment.provider_time.between(start, end)).order_by(Payment.provider_time)
        )
        return {"transactions": [{
            "id": p.provider_transaction_id, "time": p.provider_time, "amount": p.amount,
            "account": {"booking_id": str(p.booking_id)}, "create_time": p.create_time,
            "perform_time": p.perform_time or 0, "cancel_time": p.cancel_time or 0,
            "transaction": str(p.id), "state": p.provider_state, "reason": p.cancel_reason,
        } for p in rows]}

    METHODS = {
        "CheckPerformTransaction": check_perform,
        "CreateTransaction": create_transaction,
        "PerformTransaction": perform_transaction,
        "CancelTransaction": cancel_transaction,
        "CheckTransaction": check_transaction,
        "GetStatement": get_statement,
    }

    # ------------------------------------------------------------ yordamchilar

    async def _payable_booking(self, params: dict) -> Booking:
        raw_id = (params.get("account") or {}).get("booking_id")
        try:
            booking_id = uuid.UUID(str(raw_id))
        except ValueError:
            raise _booking_error(-31050, "Bron topilmadi", "Бронь не найдена", "Booking not found")
        booking = await self.bookings.lock_for_payment(booking_id)
        if booking is None:
            raise _booking_error(-31050, "Bron topilmadi", "Бронь не найдена", "Booking not found")
        overdue = booking.expires_at is not None and booking.expires_at <= datetime.now(UTC)
        if booking.status != BookingStatus.AWAITING_PAYMENT or overdue:
            raise _booking_error(-31051, "Bu bronni to'lab bo'lmaydi", "Эту бронь нельзя оплатить",
                                 "Booking cannot be paid")
        return booking

    @staticmethod
    def _check_amount(booking: Booking, params: dict) -> None:
        # Summa tiyinda, butun son. Bir tiyin farq ham — rad.
        if params.get("amount") != booking.total_amount:
            raise _wrong_amount()

    @staticmethod
    def _payme_id(params: dict) -> str:
        payme_id = params.get("id")
        if not isinstance(payme_id, str) or not payme_id or len(payme_id) > 64:
            raise PaymeError(-32600, "So'rov noto'g'ri", "Неверный запрос", "Invalid request", data="id")
        return payme_id

    async def _payment(self, payme_id: str, lock_booking: bool = False) -> Payment | None:
        payment = await self.db.scalar(select(Payment).where(Payment.provider_transaction_id == payme_id))
        if payment is not None and lock_booking:
            # Avval bron qulflanadi, keyin to'lov qayta o'qiladi — parallel Perform/Cancel
            # bir-birining natijasini ko'rib ishlaydi.
            await self.bookings.lock_for_payment(payment.booking_id)
            await self.db.refresh(payment)
        return payment

    async def _expire_if_timed_out(self, payment: Payment) -> bool:
        """12 soat o'tgan ochiq tranzaksiya — bekor qilinadi (Payme qoidasi, reason 4).

        Bu o'zgarish xato javob bilan birga ham saqlanishi kerak, shuning uchun darhol commit.
        """
        if now_ms() - payment.create_time <= TRANSACTION_TIMEOUT_MS:
            return False
        self._cancel(payment, CANCELLED, PaymentStatus.CANCELLED, REASON_TIMEOUT)
        await self.db.commit()
        return True

    @staticmethod
    def _cancel(payment: Payment, state: int, status: PaymentStatus, reason: Any) -> None:
        payment.provider_state = state
        payment.status = status
        payment.cancel_time = now_ms()
        payment.cancel_reason = int(reason) if isinstance(reason, int) else None

    @staticmethod
    def _create_result(p: Payment) -> dict:
        return {"create_time": p.create_time, "transaction": str(p.id), "state": p.provider_state}

    @staticmethod
    def _perform_result(p: Payment) -> dict:
        return {"transaction": str(p.id), "perform_time": p.perform_time, "state": p.provider_state}

    @staticmethod
    def _cancel_result(p: Payment) -> dict:
        return {"transaction": str(p.id), "cancel_time": p.cancel_time, "state": p.provider_state}
