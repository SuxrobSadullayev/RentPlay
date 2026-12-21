"""E'lonlar (TZ 6, 8, 17): listings, listing_images, listing_games, listing_accessories.

Pul — tiyinda, butun son (BigInteger). Float hech qachon: 0.1 + 0.2 != 0.3.

Qoidalarning bir qismi DB darajasida ham (CHECK constraint) yozilgan.
Service xato qilsa yoki kimdir bazaga to'g'ridan-to'g'ri yozsa ham,
masalan, manfiy narx yoki min > max muddat saqlanib qolmaydi.
"""

import enum
import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    Numeric,
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    SmallInteger,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.modules.locations.models import City, District
from app.modules.users.models import User


class ListingStatus(enum.StrEnum):
    """TZ 8.7. Holatlar orasidagi ruxsat etilgan o'tishlar service.py da."""

    DRAFT = "DRAFT"  # host to'ldiryapti, hech kimga ko'rinmaydi
    PENDING_MODERATION = "PENDING_MODERATION"  # admin tekshiruvini kutyapti
    ACTIVE = "ACTIVE"  # katalogda ko'rinadi, bron qilish mumkin
    REJECTED = "REJECTED"  # admin rad etdi (sabab bilan), tuzatib qayta yuborish mumkin
    PAUSED = "PAUSED"  # host vaqtincha yashirdi
    HIDDEN = "HIDDEN"  # ADMIN yashirdi (shikoyat, qoidabuzarlik); host o'zi qaytara olmaydi (TZ 16.3)
    ARCHIVED = "ARCHIVED"  # o'chirilgan (soft delete), qaytarib bo'lmaydi


class ConsoleModel(enum.StrEnum):
    PS4 = "PS4"
    PS4_SLIM = "PS4_SLIM"
    PS4_PRO = "PS4_PRO"
    PS5 = "PS5"
    PS5_DIGITAL = "PS5_DIGITAL"
    PS5_SLIM = "PS5_SLIM"
    PS5_SLIM_DIGITAL = "PS5_SLIM_DIGITAL"
    PS5_PRO = "PS5_PRO"


class ConsoleCondition(enum.StrEnum):
    NEW = "NEW"
    EXCELLENT = "EXCELLENT"
    GOOD = "GOOD"
    FAIR = "FAIR"


def _enum(e: type[enum.Enum]) -> Enum:
    # native_enum=False: PostgreSQL ENUM tipi emas, oddiy VARCHAR. Yangi qiymat
    # qo'shish uchun migratsiyada ALTER TYPE kerak bo'lmaydi.
    return Enum(e, native_enum=False, length=24)


class Listing(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "listings"
    __table_args__ = (
        CheckConstraint("daily_price > 0", name="daily_price_positive"),
        CheckConstraint("deposit_amount >= 0", name="deposit_non_negative"),
        CheckConstraint("delivery_price IS NULL OR delivery_price >= 0", name="delivery_price_non_negative"),
        CheckConstraint("min_rental_days >= 1", name="min_days_positive"),
        CheckConstraint(
            "max_rental_days IS NULL OR max_rental_days >= min_rental_days", name="max_days_gte_min"
        ),
        CheckConstraint("controllers_count BETWEEN 0 AND 8", name="controllers_range"),
        # Katalog so'rovi: "shu shahardagi faol e'lonlar". Ikki ustunli indeks.
        Index("ix_listings_status_city_id", "status", "city_id"),
        # Saralash uchun: "faol e'lonlar, eng yangisi/arzoni birinchi". Indekssiz Postgres
        # BARCHA faol e'lonlarni o'qib, xotirada saralaydi; indeks bilan esa tayyor tartibda
        # o'qiydi va 20 tasini topgach to'xtaydi (LIMIT).
        Index("ix_listings_status_published_at", "status", "published_at"),
        Index("ix_listings_status_daily_price", "status", "daily_price"),
    )

    # RESTRICT: e'loni (va kelajakda bronlari) bor foydalanuvchini o'chirib bo'lmaydi.
    # Foydalanuvchilar baribir soft delete qilinadi (users.status = DELETED).
    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True)
    slug: Mapped[str] = mapped_column(String(80), unique=True)
    status: Mapped[ListingStatus] = mapped_column(_enum(ListingStatus), default=ListingStatus.DRAFT)

    # --- TZ 8.1: konsol haqida
    title: Mapped[str] = mapped_column(String(120))
    description: Mapped[str] = mapped_column(Text, default="")
    console_model: Mapped[ConsoleModel] = mapped_column(_enum(ConsoleModel))
    condition: Mapped[ConsoleCondition] = mapped_column(_enum(ConsoleCondition))
    manufacture_year: Mapped[int | None] = mapped_column(SmallInteger)

    # --- TZ 8.3: komplektatsiya
    controllers_count: Mapped[int] = mapped_column(SmallInteger, default=1)
    has_hdmi_cable: Mapped[bool] = mapped_column(Boolean, default=True)
    has_power_cable: Mapped[bool] = mapped_column(Boolean, default=True)
    has_charging_cable: Mapped[bool] = mapped_column(Boolean, default=False)

    # --- TZ 8.4: narxlar (tiyinda)
    daily_price: Mapped[int] = mapped_column(BigInteger)
    deposit_amount: Mapped[int] = mapped_column(BigInteger, default=0)
    delivery_price: Mapped[int | None] = mapped_column(BigInteger)  # NULL = yetkazib berish yo'q
    min_rental_days: Mapped[int] = mapped_column(Integer, default=1)
    max_rental_days: Mapped[int | None] = mapped_column(Integer)  # NULL = cheklovsiz

    # --- TZ 8.5: joylashuv
    city_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("cities.id", ondelete="RESTRICT"))
    district_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("districts.id", ondelete="RESTRICT"))
    pickup_available: Mapped[bool] = mapped_column(Boolean, default=True)
    delivery_available: Mapped[bool] = mapped_column(Boolean, default=False)
    # MAXFIY (TZ 6.4): aniq manzil faqat tasdiqlangan brondan keyin ochiladi.
    # Ochiq javob sxemalarida bu maydon umuman yo'q.
    pickup_address: Mapped[str | None] = mapped_column(String(300))

    # --- moderatsiya
    rejection_reason: Mapped[str | None] = mapped_column(String(500))
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    archived_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    # --- reyting (TZ 14): ochilgan va yashirilmagan sharhlardan QAYTA HISOBLANADI (reviews/service.py).
    # Har so'rovda AVG() hisoblash o'rniga saqlanadi: katalogni reyting bo'yicha saralash tez bo'lsin.
    rating_avg: Mapped[Decimal | None] = mapped_column(Numeric(3, 2))
    rating_count: Mapped[int] = mapped_column(Integer, default=0)

    # lazy="selectin": e'lon yuklanganda o'yinlar va jihozlar ham bitta qo'shimcha
    # so'rov bilan keladi (async'da "lazy load" ishlamaydi — xato beradi).
    owner: Mapped[User] = relationship(lazy="selectin")
    city: Mapped[City] = relationship(lazy="selectin")
    district: Mapped[District | None] = relationship(lazy="selectin")
    # Tartib muhim: birinchi rasm (sort_order = 0) — asosiy rasm (TZ 6.1, 8.2).
    images: Mapped[list["ListingImage"]] = relationship(
        cascade="all, delete-orphan", order_by="ListingImage.sort_order", lazy="selectin"
    )
    games: Mapped[list["ListingGame"]] = relationship(
        cascade="all, delete-orphan", order_by="ListingGame.sort_order", lazy="selectin"
    )
    accessories: Mapped[list["ListingAccessory"]] = relationship(
        cascade="all, delete-orphan", order_by="ListingAccessory.sort_order", lazy="selectin"
    )


class ListingImage(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """E'lon rasmi. Faylning o'zi bazada emas, storage'da (disk / S3); bu yerda faqat kaliti.

    Nima uchun bazada emas? Rasmlar katta: baza shishib, backup sekinlashadi,
    har bir rasm so'rovi esa ma'lumotlar bazasini band qiladi. Fayllar uchun
    maxsus joy (S3 + CDN) arzonroq va tezroq.
    """

    __tablename__ = "listing_images"

    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("listings.id", ondelete="CASCADE"), index=True)
    storage_key: Mapped[str] = mapped_column(String(200), unique=True)
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)
    size_bytes: Mapped[int] = mapped_column(Integer)
    sort_order: Mapped[int] = mapped_column(SmallInteger, default=0)


class _ListingItem(UUIDPrimaryKeyMixin, TimestampMixin):
    """O'yin yoki qo'shimcha jihoz: e'longa tegishli nomlar ro'yxati."""

    name: Mapped[str] = mapped_column(String(80))
    sort_order: Mapped[int] = mapped_column(SmallInteger, default=0)


class ListingGame(_ListingItem, Base):
    """TZ 6.2 "O'yinlar ro'yxati". Alohida jadval: keyin "FIFA bor e'lonlar" deb qidirish oson."""

    __tablename__ = "listing_games"
    # CASCADE: e'lon o'chsa, uning o'yinlar ro'yxati ham o'chadi (alohida ma'nosi yo'q).
    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("listings.id", ondelete="CASCADE"), index=True)


class ListingAccessory(_ListingItem, Base):
    """TZ 8.3 "Qo'shimcha jihozlar": masalan, "PS VR2", "zaryad stantsiyasi"."""

    __tablename__ = "listing_accessories"
    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("listings.id", ondelete="CASCADE"), index=True)
