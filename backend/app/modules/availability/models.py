"""Kalendar: e'lonning band kunlari (TZ 8.6, 17 — `availability`).

Ikki jadval:

    availability_blocks   — "blok": host yopgan davr (ta'til, ta'mir) yoki keyinroq bron.
                            Host'ga ko'rinadigan va o'chiriladigan birlik.
    listing_busy_days     — blokning har bir KUNI alohida qator.
                            PRIMARY KEY (listing_id, day) — bir e'lonning bir kuni
                            faqat BITTA blokka tegishli bo'la oladi.

Nega har bir kun alohida qator? — "Ikki marta bron" (double booking)ni ma'lumotlar
bazasining o'zi taqiqlashi uchun. Faqat service'da tekshirish ("band emasmi? → yoz")
yetarli emas: ikki so'rov bir vaqtda kelsa, ikkalasi ham "band emas" deb ko'rib,
ikkalasi ham yozib qo'yadi (race condition). UNIQUE/PRIMARY KEY esa ikkinchisini
DB darajasida rad etadi — kodda qanday xato bo'lmasin.

Ijara butun kunlarda hisoblangani uchun bu yondashuv aniq va sodda. (Muqobil yo'l —
`daterange` + EXCLUDE constraint — `btree_gist` extension talab qiladi.)

Qatorlar soni cheklangan: blok ko'pi bilan 180 kun va 365 kun oldinga.
"""

import enum
import uuid
from datetime import date

from sqlalchemy import CheckConstraint, Date, Enum, ForeignKey, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, TimestampMixin, UUIDPrimaryKeyMixin


class BlockKind(enum.StrEnum):
    HOST_BLOCK = "HOST_BLOCK"  # host o'zi yopgan (ta'til, shaxsiy foydalanish)
    BOOKING = "BOOKING"  # bron egallagan (9-bosqich). Host uni qo'lda o'chira olmaydi.


class AvailabilityBlock(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "availability_blocks"
    __table_args__ = (CheckConstraint("end_date >= start_date", name="dates_order"),)

    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("listings.id", ondelete="CASCADE"), index=True)
    kind: Mapped[BlockKind] = mapped_column(Enum(BlockKind, native_enum=False, length=20))
    # Ikkala sana ham KIRADI: 25–27 = 25, 26, 27 (3 kun).
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    # Faqat host ko'radi ("ta'tildaman"). Renter faqat "band" degan ma'lumotni oladi.
    note: Mapped[str | None] = mapped_column(String(200))
    # BOOKING bloki qaysi bronniki. Bron bekor bo'lsa, blok (va kunlar) o'chiriladi.
    # unique: bitta bronga bitta blok.
    booking_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("bookings.id", ondelete="CASCADE"), unique=True
    )

    # passive_deletes: kunlarni DB o'zi o'chiradi (ON DELETE CASCADE) — har birini
    # alohida yuklab o'chirish shart emas.
    days: Mapped[list["BusyDay"]] = relationship(cascade="all, delete-orphan", passive_deletes=True)


class BusyDay(TimestampMixin, Base):
    __tablename__ = "listing_busy_days"

    # Ikki ustunli PRIMARY KEY — asosiy himoya. U indeks ham: "shu e'lonning
    # shu oraliqdagi band kunlari" so'rovi (kalendar, katalog filtri) shu indeksdan foydalanadi.
    listing_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("listings.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    block_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("availability_blocks.id", ondelete="CASCADE"), index=True
    )
