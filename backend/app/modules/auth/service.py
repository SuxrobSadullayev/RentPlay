"""Auth biznes logikasi.

Bu yerda HTTP yo'q (Request, status kodlar yo'q) — faqat qoidalar:
kim kod olishi mumkin, kod qachon yaroqli, sessiya qanday yangilanadi.
Shuning uchun bu klassni endpoint'dan ham, testdan ham, kelajakda
fon vazifasidan ham bir xil chaqirish mumkin.

Asosiy qoida: har bir public metod oxirida bitta `commit` — yoki
hammasi saqlanadi, yoki hech narsa (tranzaksiya).
"""

import hmac
import logging
import math
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Literal

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import security
from app.core.config import Settings
from app.core.exceptions import AppError, Conflict, Forbidden, NotAuthenticated, NotFound, TooManyRequests
from app.core.ratelimit import client_ip_key, get_rate_limiter
from app.core.sms import SmsSender, SmsUnavailable
from app.modules.auth.models import AuthSession, OtpCode, OtpPurpose
from app.modules.auth.otp import SMS_TEXT, issue_otp
from app.modules.auth.schemas import RegisterIn, TokenPair
from app.modules.notifications.service import notify_admins
from app.modules.telegram.client import TelegramClient, TelegramError
from app.modules.telegram.service import TelegramService, bot_url
from app.modules.users.models import Role, User, UserRole


@dataclass
class ClientInfo:
    """Sessiya qaysi qurilmadan ochilgani (foydalanuvchi o'z sessiyalarini ko'rishi uchun)."""

    user_agent: str | None = None
    ip_address: str | None = None


logger = logging.getLogger("rentplay.auth")


def _now() -> datetime:
    return datetime.now(UTC)


SMS_BUDGET_WINDOW_SECONDS = 24 * 3600  # oyna UTC bo'yicha: hisob Toshkent vaqti bilan 05:00 da yangilanadi

OtpChannel = Literal["telegram", "sms", "telegram_link"]


@dataclass
class OtpSent:
    expires_in: int
    resend_in: int
    channel: OtpChannel  # telegram — botga ketdi; sms; telegram_link — avval botni ochib raqamni yuborish kerak
    telegram_url: str | None


class OtpUnavailable(AppError):
    status_code = 503
    code = "OTP_UNAVAILABLE"


class SmsBudgetExhausted(SmsUnavailable):
    """Kunlik SMS chegarasi tugagan. Mijozga sabab aytilmaydi (oddiy SMS_UNAVAILABLE)."""


class AuthService:
    def __init__(self, session: AsyncSession, settings: Settings, sms: SmsSender,
                 telegram: TelegramClient | None = None):
        self.db = session
        self.settings = settings
        self.sms = sms
        self.telegram = telegram

    # ------------------------------------------------------------------ OTP

    async def send_otp(self, phone: str, purpose: OtpPurpose, client: ClientInfo) -> OtpSent:
        # Raqamni bazadan qidirishdan OLDIN: "topilmadi / ro'yxatdan o'tgan" javoblari ham sanaladi, aks holda
        # bitta joydan minglab raqamni tekshirib, kim saytda borligini bilib olish mumkin edi.
        ip_key = f"otp:ip:{client_ip_key(client.ip_address)}"
        if not await get_rate_limiter().hit(ip_key, self.settings.otp_requests_per_ip,
                                            self.settings.otp_ip_window_seconds):
            raise TooManyRequests("Juda ko'p so'rov. Birozdan keyin qayta urinib ko'ring", code="OTP_IP_LIMIT")

        user = await self._get_user_by_phone(phone)
        if purpose == OtpPurpose.REGISTER and user:
            raise Conflict("Bu raqam allaqachon ro'yxatdan o'tgan", code="PHONE_ALREADY_REGISTERED")
        if purpose != OtpPurpose.REGISTER and not user:
            raise NotFound("Bu raqam bilan foydalanuvchi topilmadi", code="USER_NOT_FOUND")

        await self._check_otp_rate_limit(phone, purpose)

        code = await issue_otp(self.db, self.settings, phone, purpose)
        await self.db.commit()
        # Kod commit'dan KEYIN yuboriladi: bazada saqlanmagan kod foydalanuvchiga ketmasligi kerak.
        channel = await self._deliver_otp(phone, code)
        return OtpSent(
            expires_in=self.settings.otp_ttl_minutes * 60,
            resend_in=self.settings.otp_resend_seconds,
            channel=channel,
            telegram_url=bot_url(self.telegram) if self.telegram and channel != "sms" else None,
        )

    async def _deliver_otp(self, phone: str, code: str) -> OtpChannel:
        """Kanal: ulangan Telegram → SMS (Eskiz sozlangan yoki bot o'chiq bo'lsa) → "botni oching" havolasi.

        Raqam botga hali ulanmagan bo'lsa, kod hech qayerga ketmaydi: foydalanuvchi botda raqamini yuborgach, bot
        YANGI kod jo'natadi (`TelegramService._on_contact`). Shuning uchun ulanmagan raqamga so'rov SMS puli sarflamaydi.
        """
        if self.telegram is not None:
            try:
                if await TelegramService(self.db, self.settings, self.telegram).deliver_otp(phone, code):
                    return "telegram"
            except TelegramError as e:
                logger.warning("Telegram'ga kod yuborilmadi (%s)", e.status)
                if self.settings.sms_provider != "eskiz":
                    raise OtpUnavailable("Kodni yuborib bo'lmadi. Birozdan keyin qayta urinib ko'ring") from None
        if self.telegram is None or self.settings.sms_provider == "eskiz":
            try:
                await self._spend_sms_budget()
            except SmsBudgetExhausted:
                if self.telegram is None:
                    raise
                return "telegram_link"  # SMS tugadi, lekin bot bepul: foydalanuvchi kodni o'sha yerdan oladi
            await self.sms.send(phone, SMS_TEXT.format(code=code))
            return "sms"
        if self.settings.app_env in ("development", "test") and self.settings.sms_provider == "console":
            # Faqat development: kod terminalga ham chiqadi (botni ulamasdan sinash uchun). Production log'ga — hech qachon.
            await self.sms.send(phone, SMS_TEXT.format(code=code))
        return "telegram_link"

    async def _spend_sms_budget(self) -> None:
        """Pullik SMS'dan oldin chaqiriladi: kunlik chegara + adminlarga ogohlantirish.

        IP limiti bitta hujumchini to'xtatadi, minglab IP'li botnet'ni esa yo'q. Bu — oxirgi himoya: nima bo'lganda
        ham bir kunda `sms_daily_limit` tadan ortiq SMS puli ketmaydi. Hisoblagich atomar (Redis INCR), shuning
        uchun har bir tartib raqamini faqat BITTA so'rov oladi — ogohlantirish ham bir martadan yoziladi.
        """
        if self.settings.sms_provider != "eskiz":
            return
        limit = self.settings.sms_daily_limit
        used = await get_rate_limiter().count("sms:day", SMS_BUDGET_WINDOW_SECONDS)
        if used == limit + 1:
            logger.error("Kunlik SMS chegarasi tugadi (%s)", limit)
            await notify_admins(self.db, "admin.sms_limit_reached", "Kunlik SMS chegarasi tugadi",
                                f"Bugun {limit} ta SMS yuborildi, yangilari to'xtatildi. Hujum bo'lishi mumkin.")
            await self.db.commit()
        elif used == math.ceil(limit * 0.8) and used < limit:
            logger.warning("Kunlik SMS chegarasining 80%% ishlatildi (%s/%s)", used, limit)
            await notify_admins(self.db, "admin.sms_limit_near", "SMS chegarasi tugayapti",
                                f"Bugun {used} ta SMS yuborildi, kunlik chegara — {limit} ta.")
            await self.db.commit()
        if used > limit:
            raise SmsBudgetExhausted("SMS yuborib bo'lmadi. Birozdan keyin qayta urinib ko'ring")

    async def _check_otp_rate_limit(self, phone: str, purpose: OtpPurpose) -> None:
        """TZ 7.4: OTP qayta yuborish limiti. SMS pullik va spam uchun ishlatilishi mumkin."""
        now = _now()
        last_sent = await self.db.scalar(
            select(func.max(OtpCode.created_at)).where(
                OtpCode.phone == phone, OtpCode.purpose == purpose
            )
        )
        if last_sent:
            wait = self.settings.otp_resend_seconds - int((now - last_sent).total_seconds())
            if wait > 0:
                raise TooManyRequests(f"Qayta yuborish uchun {wait} soniya kuting", code="OTP_RESEND_TOO_SOON")

        sent_last_hour = await self.db.scalar(
            select(func.count()).where(
                OtpCode.phone == phone, OtpCode.created_at > now - timedelta(hours=1)
            )
        )
        if sent_last_hour >= self.settings.otp_max_per_hour:
            raise TooManyRequests("Juda ko'p urinish. Birozdan keyin qayta urining", code="OTP_HOURLY_LIMIT")

    async def _consume_otp(self, phone: str, purpose: OtpPurpose, code: str) -> None:
        """Kodni tekshiradi va "ishlatilgan" deb belgilaydi (commit chaqiruvchida)."""
        # FOR UPDATE: bir vaqtda kelgan ikki so'rov bitta kodni ikki marta ishlata olmaydi —
        # ikkinchisi birinchisi tugashini kutadi va kodni allaqachon ishlatilgan holda ko'radi.
        otp = await self.db.scalar(
            select(OtpCode)
            .where(
                OtpCode.phone == phone,
                OtpCode.purpose == purpose,
                OtpCode.consumed_at.is_(None),
                OtpCode.expires_at > _now(),
            )
            .order_by(OtpCode.created_at.desc())
            .limit(1)
            .with_for_update()
        )
        if otp is None:
            raise AppError("Kod muddati o'tgan yoki so'ralmagan. Yangi kod oling", code="OTP_EXPIRED")
        if otp.attempts >= self.settings.otp_max_attempts:
            raise TooManyRequests("Urinishlar soni tugadi. Yangi kod oling", code="OTP_TOO_MANY_ATTEMPTS")

        # compare_digest: solishtirish vaqti qaysi belgida farq borligini oshkor qilmaydi.
        if not hmac.compare_digest(otp.code_hash, security.hash_token(code)):
            otp.attempts += 1
            await self.db.commit()  # xato urinish xato chiqarsak ham saqlanishi shart
            left = self.settings.otp_max_attempts - otp.attempts
            raise AppError(f"Kod noto'g'ri. Qolgan urinishlar: {left}", code="OTP_INVALID")

        otp.consumed_at = _now()

    # ------------------------------------------------------- register / login

    async def register(self, data: RegisterIn, client: ClientInfo) -> tuple[User, TokenPair]:
        await self._consume_otp(data.phone, OtpPurpose.REGISTER, data.code)
        now = _now()
        user = User(
            phone=data.phone,
            first_name=data.first_name,
            last_name=data.last_name,
            password_hash=security.hash_password(data.password) if data.password else None,
            phone_verified_at=now,  # OTP orqali kelgani uchun raqam tasdiqlangan
            terms_accepted_at=now,
            roles=[UserRole(role=Role.RENTER)],  # har kim ijarachi bo'lib boshlaydi
        )
        self.db.add(user)
        try:
            await self.db.flush()  # INSERT hozir bajariladi: unique buzilsa shu yerda bilamiz
        except IntegrityError:
            # Ikki so'rov bir vaqtda bir raqamni ro'yxatdan o'tkazmoqchi bo'ldi;
            # tekshiruv emas, DB'dagi UNIQUE indeks oxirgi himoya.
            await self.db.rollback()
            raise Conflict("Bu raqam allaqachon ro'yxatdan o'tgan", code="PHONE_ALREADY_REGISTERED")
        tokens = await self._open_session(user, client)
        await self.db.commit()
        return user, tokens

    async def login_with_otp(self, phone: str, code: str, client: ClientInfo) -> tuple[User, TokenPair]:
        await self._consume_otp(phone, OtpPurpose.LOGIN, code)
        user = await self._get_user_by_phone(phone)
        if user is None:
            raise NotFound("Foydalanuvchi topilmadi", code="USER_NOT_FOUND")
        self._ensure_active(user)
        tokens = await self._open_session(user, client)
        await self.db.commit()
        return user, tokens

    async def login_with_password(self, phone: str, password: str, client: ClientInfo) -> tuple[User, TokenPair]:
        # Brute-force himoyasi: parolni tekshirishdan OLDIN. Ikki kalit:
        #   telefon — bitta akkauntga parol terib ko'rish;
        #   IP      — bitta joydan ko'p akkauntlarni sinash (password spraying).
        limiter = get_rate_limiter()
        window = self.settings.login_window_seconds
        allowed_phone = await limiter.hit(f"login:phone:{phone}", self.settings.login_attempts_per_phone, window)
        allowed_ip = await limiter.hit(f"login:ip:{client_ip_key(client.ip_address)}",
                                       self.settings.login_attempts_per_ip, window)
        if not (allowed_phone and allowed_ip):
            raise TooManyRequests("Juda ko'p urinish. Birozdan keyin qayta urinib ko'ring yoki SMS orqali kiring",
                                  code="LOGIN_RATE_LIMIT")
        user = await self._get_user_by_phone(phone)
        if user is None or user.password_hash is None:
            # Raqam mavjud bo'lmasa ham hash tekshiruvi qilinadi: javob vaqti bir xil
            # bo'lishi uchun. Xabar ham bir xil — "raqam yoki parol noto'g'ri".
            security.verify_password(password, security.DUMMY_PASSWORD_HASH)
            raise NotAuthenticated("Telefon raqami yoki parol noto'g'ri", code="INVALID_CREDENTIALS")
        if not security.verify_password(password, user.password_hash):
            raise NotAuthenticated("Telefon raqami yoki parol noto'g'ri", code="INVALID_CREDENTIALS")
        self._ensure_active(user)
        tokens = await self._open_session(user, client)
        await self.db.commit()
        return user, tokens

    async def reset_password(self, phone: str, code: str, new_password: str) -> None:
        await self._consume_otp(phone, OtpPurpose.RESET_PASSWORD, code)
        user = await self._get_user_by_phone(phone)
        if user is None:
            raise NotFound("Foydalanuvchi topilmadi", code="USER_NOT_FOUND")
        user.password_hash = security.hash_password(new_password)
        # Parol o'zgardi — barcha qurilmalardan chiqaramiz (parol o'g'irlangan bo'lishi mumkin).
        await self._revoke_all_sessions(user.id)
        await self.db.commit()

    # ------------------------------------------------------------- sessions

    async def refresh(self, refresh_token: str) -> TokenPair:
        token_hash = security.hash_token(refresh_token)
        auth_session = await self.db.scalar(
            select(AuthSession).where(AuthSession.refresh_token_hash == token_hash).with_for_update()
        )
        if auth_session is None:
            # Balki bu allaqachon almashtirilgan eski token? Unda kimdir uni o'g'irlagan:
            # haqiqiy egasi yoki o'g'ri yangisini oldi. Kim ekanini bilmaymiz —
            # xavfsizlik uchun sessiyani butunlay yopamiz (refresh token reuse detection).
            stolen = await self.db.scalar(
                select(AuthSession).where(AuthSession.previous_token_hash == token_hash)
            )
            if stolen and stolen.revoked_at is None:
                stolen.revoked_at = _now()
                await self.db.commit()
            raise NotAuthenticated("Sessiya yaroqsiz. Qayta kiring", code="INVALID_REFRESH_TOKEN")

        if auth_session.revoked_at is not None or auth_session.expires_at <= _now():
            raise NotAuthenticated("Sessiya tugagan. Qayta kiring", code="INVALID_REFRESH_TOKEN")

        user = await self.db.get(User, auth_session.user_id)
        self._ensure_active(user)

        new_token = security.generate_refresh_token()
        auth_session.previous_token_hash = token_hash
        auth_session.refresh_token_hash = security.hash_token(new_token)
        auth_session.expires_at = _now() + timedelta(days=self.settings.refresh_token_ttl_days)
        await self.db.commit()
        return self._token_pair(user.id, auth_session.id, new_token)

    async def logout(self, session_id: uuid.UUID) -> None:
        await self.db.execute(
            update(AuthSession)
            .where(AuthSession.id == session_id, AuthSession.revoked_at.is_(None))
            .values(revoked_at=_now())
        )
        await self.db.commit()

    async def list_sessions(self, user_id: uuid.UUID) -> list[AuthSession]:
        result = await self.db.scalars(
            select(AuthSession)
            .where(
                AuthSession.user_id == user_id,
                AuthSession.revoked_at.is_(None),
                AuthSession.expires_at > _now(),
            )
            .order_by(AuthSession.updated_at.desc())
        )
        return list(result)

    async def revoke_session(self, user_id: uuid.UUID, session_id: uuid.UUID) -> None:
        """Boshqa qurilmadan chiqarish ("telefonim yo'qoldi")."""
        result = await self.db.execute(
            update(AuthSession)
            .where(
                AuthSession.id == session_id,
                AuthSession.user_id == user_id,  # faqat O'Z sessiyasini yopa oladi
                AuthSession.revoked_at.is_(None),
            )
            .values(revoked_at=_now())
        )
        if result.rowcount == 0:
            raise NotFound("Sessiya topilmadi", code="SESSION_NOT_FOUND")
        await self.db.commit()

    async def _open_session(self, user: User, client: ClientInfo) -> TokenPair:
        refresh_token = security.generate_refresh_token()
        auth_session = AuthSession(
            id=uuid.uuid4(),
            user_id=user.id,
            refresh_token_hash=security.hash_token(refresh_token),
            expires_at=_now() + timedelta(days=self.settings.refresh_token_ttl_days),
            user_agent=(client.user_agent or "")[:255] or None,
            ip_address=client.ip_address,
        )
        self.db.add(auth_session)
        return self._token_pair(user.id, auth_session.id, refresh_token)

    async def _revoke_all_sessions(self, user_id: uuid.UUID) -> None:
        await self.db.execute(
            update(AuthSession)
            .where(AuthSession.user_id == user_id, AuthSession.revoked_at.is_(None))
            .values(revoked_at=_now())
        )

    def _token_pair(self, user_id: uuid.UUID, session_id: uuid.UUID, refresh_token: str) -> TokenPair:
        return TokenPair(
            access_token=security.create_access_token(user_id, session_id),
            refresh_token=refresh_token,
            expires_in=self.settings.access_token_ttl_minutes * 60,
        )

    # -------------------------------------------------------------- helpers

    async def _get_user_by_phone(self, phone: str) -> User | None:
        return await self.db.scalar(select(User).where(User.phone == phone))

    @staticmethod
    def _ensure_active(user: User | None) -> None:
        if user is None or not user.is_active:
            raise Forbidden("Akkaunt bloklangan yoki o'chirilgan", code="ACCOUNT_INACTIVE")
