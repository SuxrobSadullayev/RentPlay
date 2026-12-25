"""Ilova sozlamalari.

Sozlamalar koddan emas, muhit o'zgaruvchilaridan (yoki .env fayldan)
o'qiladi. Shunda bitta kod development, staging va production'da
turli bazalar va kalitlar bilan ishlaydi, maxfiy ma'lumotlar esa
git'ga tushmaydi.
"""

from functools import lru_cache
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class CancellationTier(BaseModel):
    """"Boshlanishiga kamida `days_before` kun qolganda bekor qilinsa, `refund_bps` qaytadi" (10000 = 100%)."""

    days_before: int = Field(ge=0, le=365)
    refund_bps: int = Field(ge=0, le=10_000)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: Literal["development", "test", "staging", "production"] = "development"
    # Biznes sanalari (bugun, bron kunlari) shu vaqt zonasida hisoblanadi.
    app_timezone: str = "Asia/Tashkent"
    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5433/rentplay"
    api_prefix: str = "/api/v1"

    # --- Auth ---
    # Kamida 32 belgi: qisqa kalitni brute-force bilan topish mumkin.
    jwt_secret: str = Field(min_length=32)
    jwt_algorithm: str = "HS256"
    access_token_ttl_minutes: int = 15
    refresh_token_ttl_days: int = 30

    # --- OTP (TZ 7.4) ---
    otp_length: int = 6
    otp_ttl_minutes: int = 5  # kod amal qilish muddati
    otp_max_attempts: int = 5  # bitta kodni necha marta noto'g'ri kiritish mumkin
    otp_resend_seconds: int = 60  # qayta yuborish orasidagi minimal vaqt
    otp_max_per_hour: int = 5  # bitta raqamga soatiga nechta SMS
    # Bitta IP'dan (hamma raqamlar bo'yicha). Juda past qo'ymang: mobil operatorlar va umumiy Wi-Fi'da
    # o'nlab odam bitta IP ortida bo'ladi (CGNAT).
    otp_requests_per_ip: int = 30
    otp_ip_window_seconds: int = 3600

    # --- Fayllar (TZ 8.2) ---
    # Development: rasmlar shu papkaga yoziladi va `/media` yo'li orqali beriladi.
    # Production'da S3 ishlatiladi (storage.py ga yangi klass qo'shiladi, qolgan kod o'zgarmaydi).
    media_root: str = "media"
    media_base_url: str = "http://127.0.0.1:8000/media"
    listing_max_images: int = 10  # TZ: "maksimal 10 ta rasm"
    listing_image_max_mb: int = 10
    # Rasm shu o'lchamdan katta bo'lsa, kichraytiriladi (uzun tomoni bo'yicha, pikselda).
    listing_image_max_side: int = 2000
    # Yopiq fayllar (topshirish, nizo, chat rasmlari) — imzolangan havola orqali.
    files_base_url: str = "http://127.0.0.1:8000/api/v1/files"
    file_url_ttl_seconds: int = 3600

    # --- Himoya ---
    # Bitta so'rov hajmi (MB). Eng kattasi — dalolatnoma: 8 ta rasm × 10 MB. nginx'da ham shu chegara.
    max_request_mb: int = 90
    # Ochiq WebSocket shuncha soniyada sessiyani qayta tekshiradi (logout, bloklash, parol almashtirish).
    ws_session_check_seconds: int = 60
    # Frontend manzillari (CORS). Vergul bilan: "https://rentplay.uz,https://www.rentplay.uz"
    cors_origins: str = "http://localhost:3000"

    # --- Redis (ixtiyoriy; production'da majburiy) ---
    redis_url: str | None = None  # masalan "redis://redis:6379/0"
    # Parol bilan kirish: bitta raqamga va bitta IP'dan (15 daqiqada).
    login_attempts_per_phone: int = 5
    login_attempts_per_ip: int = 30
    login_window_seconds: int = 900

    # --- SMS (TZ 7.4) ---
    sms_provider: Literal["console", "eskiz"] = "console"
    eskiz_base_url: str = "https://notify.eskiz.uz/api"
    eskiz_email: str = ""
    eskiz_password: str = ""
    eskiz_sender: str = "4546"  # Eskiz bergan jo'natuvchi nomi/raqami
    # Butun sayt uchun kunlik pullik SMS chegarasi: hujum bo'lsa ham zarar shu summadan oshmaydi.
    # 80% da va tugaganda adminlarga bildirishnoma boradi.
    sms_daily_limit: int = Field(default=500, ge=1)

    # --- Telegram bot (TZ 15): OTP kodlari va xabarnomalar ---
    # Token BotFather'dan olinadi va MAXFIY — faqat .env'da, git'ga hech qachon tushmaydi.
    # Ikkalasi bo'sh bo'lsa, bot o'chiq: kodlar SMS (yoki development'da terminal) orqali ketadi.
    telegram_bot_token: str = ""
    telegram_bot_username: str = ""  # @ belgisisiz, masalan "rentplaygo_bot" — saytdagi t.me havolasi uchun
    telegram_api_url: str = "https://api.telegram.org"

    # --- Kalendar (TZ 8.6) ---
    calendar_horizon_days: int = 365  # necha kun oldinga band qilish/bron mumkin

    # --- Bronlar (TZ 9) ---
    # Keyinchalik admin paneldagi `system_settings` ga ko'chadi (TZ 9.5: "admin tomonidan konfiguratsiya").
    booking_host_response_hours: int = 24  # host shu vaqt ichida javob bermasa → EXPIRED (TZ 9.2)
    booking_payment_hours: int = 12  # host tasdiqlagach, renter shu vaqt ichida to'lashi kerak
    booking_max_pending_per_renter: int = 3  # kalendarlarni so'rovlar bilan "bosib qo'yish"ga qarshi
    # Platforma komissiyasi, basis point'da: 1000 bps = 10%. Foiz emas, butun son —
    # pul hisobida kasr sonlar (float) ishlatilmaydi.
    platform_commission_bps: int = 1000
    # Ijara yakunlangandan (yoki bron yopilgandan) necha kun keyin pul host'ga o'tkaziladi (egasining qarori D3).
    payout_hold_days: int = Field(default=2, ge=0)
    # To'lovdan keyin IJARACHI bekor qilsa (TZ 9.5; egasining qarori D2, 2026-12-25). Host bekor qilsa yoki
    # konsolni topshirmasa — har doim 100%. O'zgartirilsa, faqat YANGI bronlarga ta'sir qiladi (nusxa bronda).
    # .env'da: CANCELLATION_POLICY=[{"days_before":2,"refund_bps":10000},{"days_before":0,"refund_bps":0}]
    cancellation_policy: list[CancellationTier] = [
        CancellationTier(days_before=2, refund_bps=10_000),
        CancellationTier(days_before=1, refund_bps=5_000),
        CancellationTier(days_before=0, refund_bps=0),
    ]

    # --- Topshirish va qaytarish (TZ 11.3, 11.4) ---
    handover_min_photos: int = 2  # kamida konsol va joystick rasmi
    handover_max_photos: int = 8
    # Renter konsolni qaytargach, host shu vaqt ichida qabul qilmasa yoki zarar haqida
    # xabar bermasa — bron avtomatik yakunlanadi (host renter'ni "garovda" ushlab turolmasin).
    return_confirm_hours: int = 48

    # --- Chat (TZ 13) ---
    chat_messages_per_minute: int = 20  # spam cheklovi: bitta foydalanuvchi, bitta chat
    chat_images_per_day: int = 10  # "rasm yuborish (cheklangan)"
    chat_after_completion_days: int = 14

    # --- Sharhlar (TZ 14) ---
    review_window_days: int = 14  # yakunlangandan keyin shuncha kun ichida yoziladi; keyin ochiladi  # yakunlangan bron chati shuncha kun ochiq turadi

    # --- Payme (TZ 10) ---
    # Kassa ID va kalit Payme biznes kabinetidan olinadi. Kalit — MAXFIY: faqat .env'da,
    # git'ga hech qachon tushmaydi. Bo'sh bo'lsa, Payme so'rovlari rad etiladi.
    payme_merchant_id: str = ""
    payme_key: str = ""
    payme_checkout_url: str = "https://checkout.test.paycom.uz"  # production: https://checkout.paycom.uz
    # To'lovdan keyin Payme foydalanuvchini qaytaradigan sahifa (frontend).
    frontend_url: str = "http://localhost:3000"

    @field_validator("cancellation_policy")
    @classmethod
    def _policy_is_consistent(cls, tiers: list[CancellationTier]) -> list[CancellationTier]:
        days = [t.days_before for t in tiers]
        if not tiers or days[-1] != 0 or days != sorted(set(days), reverse=True):
            raise ValueError("CANCELLATION_POLICY: kunlar kamayish tartibida va oxirgisi 0 bo'lsin")
        refunds = [t.refund_bps for t in tiers]
        if refunds != sorted(refunds, reverse=True):
            raise ValueError("CANCELLATION_POLICY: kechroq bekor qilganda ko'proq qaytishi mumkin emas")
        return tiers

    @model_validator(mode="after")
    def _production_is_safe(self) -> "Settings":
        """Production xavfli standart qiymatlar bilan ishga TUSHMASIN — xato darhol, ochiq ko'rinsin."""
        if self.app_env != "production":
            return self
        problems = []
        if not self.redis_url:
            problems.append("REDIS_URL (bir nechta worker: rate limit va chat)")
        sms_ready = self.sms_provider == "eskiz" and bool(self.eskiz_email and self.eskiz_password)
        telegram_ready = bool(self.telegram_bot_token and self.telegram_bot_username)
        if not (sms_ready or telegram_ready):
            problems.append("OTP kanali: TELEGRAM_BOT_TOKEN + TELEGRAM_BOT_USERNAME yoki SMS_PROVIDER=eskiz + ESKIZ_*")
        if not (self.payme_merchant_id and self.payme_key):
            problems.append("PAYME_MERCHANT_ID va PAYME_KEY")
        if "test.paycom.uz" in self.payme_checkout_url:
            problems.append("PAYME_CHECKOUT_URL (hali test muhiti)")
        if any(u.startswith("http://") for u in (self.media_base_url, self.files_base_url, self.frontend_url)):
            problems.append("MEDIA_BASE_URL / FILES_BASE_URL / FRONTEND_URL https bo'lishi kerak")
        if "localhost" in self.cors_origins or "127.0.0.1" in self.database_url:
            problems.append("CORS_ORIGINS / DATABASE_URL hali lokal")
        if problems:
            raise ValueError("Production sozlamalari to'liq emas: " + "; ".join(problems))
        return self


@lru_cache
def get_settings() -> Settings:
    """Sozlamalarni bir marta o'qib, keyin keshdan qaytaradi."""
    return Settings()
