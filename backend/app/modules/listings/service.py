"""E'lonlar: yaratish, tahrirlash, holatlar (state machine) va moderatsiya.

Holatlar orasidagi o'tishlar (TZ 8.7, 16.3):

    DRAFT ──submit──► PENDING_MODERATION ──approve──► ACTIVE ◄──resume── PAUSED
      ▲                  │                          │  └──pause──────────►┘
      │                reject                       │
      └─(tahrir)── REJECTED ──submit──► ...         └─ mazmun tahriri → PENDING_MODERATION
    istalgan holat (ARCHIVED'dan tashqari) ──archive──► ARCHIVED (yakuniy)
    ACTIVE / PAUSED ──admin: hide (sabab)──► HIDDEN ──admin: unhide──► ACTIVE

Asosiy qoidalar:
- Faqat HOST e'lon yaratadi. Boshqaning e'loni "topilmadi" (404) — 403 emas:
  begona ID'lar bor-yo'qligini bilib olish imkoni bo'lmasin.
- ACTIVE e'lonning MAZMUNI (sarlavha, tavsif, model, joylashuv...) o'zgarsa,
  u qayta moderatsiyaga ketadi. Aks holda tasdiqlangan "toza" e'lonni keyin
  boshqa narsaga almashtirish mumkin bo'lardi (bait-and-switch).
  Narx va ijara shartlari esa moderatsiyasiz o'zgaradi — bu oddiy biznes.
- Holat o'zgartiruvchi amallar qatorni `SELECT ... FOR UPDATE` bilan qulflaydi:
  admin tasdiqlayotgan paytda host ham tahrirlasa, ikkalasi navbat bilan bajariladi.
- Katalogda faqat ACTIVE e'lonlar va faqat FAOL egalarniki ko'rinadi:
  bloklangan host'ning e'lonlari darhol yo'qoladi.
- Rasm qo'shish ham mazmun o'zgarishi: yangi rasm qayta moderatsiyadan o'tadi
  (aks holda tasdiqlangandan keyin nomaqbul rasm qo'shish mumkin bo'lardi).
"""

import asyncio
import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import Select, and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import raiseload

from app.core.config import get_settings
from app.core.exceptions import AppError, Conflict, NotFound, forbid_own_case
from app.core.pagination import PageParams
from app.core.slug import unique_slug
from app.core.storage import Storage
from app.modules.availability.models import BusyDay
from app.modules.bookings.service import live_bookings_exist
from app.modules.audit.service import record
from app.modules.listings.images import process_image
from app.modules.listings.models import (
    ConsoleModel,
    Listing,
    ListingAccessory,
    ListingGame,
    ListingImage,
    ListingStatus,
)
from app.modules.listings.schemas import CatalogFilters, CatalogSort, ListingCreateIn, ListingUpdateIn
from app.modules.locations.service import LocationService
from app.modules.users.models import User, UserStatus

S = ListingStatus

# Bu maydonlar o'zgarsa, ACTIVE/PAUSED e'lon qayta moderatsiyaga ketadi.
CONTENT_FIELDS = frozenset({
    "title", "description", "console_model", "condition", "manufacture_year",
    "controllers_count", "has_hdmi_cable", "has_power_cable", "has_charging_cable",
    "games", "accessories", "city_id", "district_id", "pickup_address",
})
EDITABLE = {S.DRAFT, S.REJECTED, S.ACTIVE, S.PAUSED}
MIN_DESCRIPTION = 20


class ListingNotFound(NotFound):
    code = "LISTING_NOT_FOUND"


class ListingStatusConflict(Conflict):
    """Amal e'lonning hozirgi holatida mumkin emas (masalan, DRAFT'ni pauza qilish)."""

    code = "LISTING_STATUS_CONFLICT"


class ListingIncomplete(AppError):
    code = "LISTING_INCOMPLETE"


class ImageNotFound(NotFound):
    code = "IMAGE_NOT_FOUND"


class ImageTooLarge(AppError):
    status_code = 413
    code = "IMAGE_TOO_LARGE"


def _escape_like(value: str) -> str:
    """Qidiruv matnidagi % va _ ni oddiy belgi qilish (aks holda "%" hamma narsani topadi)."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


# Har bir saralashning oxirida `id`: narxi bir xil e'lonlar sahifadan sahifaga
# "sakrab" o'tmasligi uchun tartib har doim bir xil (deterministik) bo'lishi shart.
SORTS = {
    CatalogSort.NEWEST: (Listing.published_at.desc(), Listing.id),
    CatalogSort.PRICE_ASC: (Listing.daily_price.asc(), Listing.id),
    CatalogSort.PRICE_DESC: (Listing.daily_price.desc(), Listing.id),
    # Reytingsizlar oxirida; teng reytingda — sharhi ko'prog'i oldinda (5.0 dan 1 ta sharh < 4.9 dan 40 ta).
    CatalogSort.RATING: (Listing.rating_avg.desc().nulls_last(), Listing.rating_count.desc(), Listing.id),
}


def _owner_is_active():
    """SQL'da `User.is_active` ning aynan o'zi (models.py dagi property bilan bir xil mantiq)."""
    return or_(
        User.status == UserStatus.ACTIVE,
        and_(User.status == UserStatus.BLOCKED, User.blocked_until.is_not(None),
             User.blocked_until <= func.now()),
    )


async def _paginate(db: AsyncSession, query: Select, page: PageParams) -> tuple[list[Listing], int]:
    total = await db.scalar(select(func.count()).select_from(query.order_by(None).subquery()))
    items = (await db.scalars(query.limit(page.limit).offset(page.offset))).all()
    return list(items), total or 0


class ListingService:
    def __init__(self, session: AsyncSession, storage: Storage):
        self.db = session
        self.storage = storage
        self.settings = get_settings()

    # ============================================================ ommaviy

    async def model_summary(self) -> list[tuple[ConsoleModel, int, int]]:
        """Har bir model bo'yicha faol e'lonlar soni va eng arzon narx — BITTA so'rov (GROUP BY).

        Har model uchun alohida katalog so'rovi (8 ta) o'rniga baza o'zi guruhlab sanaydi.
        Faqat katalogda ko'rinadigan e'lonlar (ACTIVE, egasi bloklanmagan) — reklama katalog bilan mos bo'lsin.
        """
        rows = await self.db.execute(
            select(Listing.console_model, func.count(), func.min(Listing.daily_price))
            .join(User, Listing.owner_id == User.id)
            .where(Listing.status == S.ACTIVE, _owner_is_active())
            .group_by(Listing.console_model)
        )
        # Tartib — modellar enum'da e'lon qilingan tartibda (PS4 → PS5 Pro), alifbo bo'yicha emas.
        order = list(ConsoleModel)
        return sorted(((model, count, price) for model, count, price in rows.all()), key=lambda r: order.index(r[0]))

    async def search(self, page: PageParams, f: CatalogFilters):
        """Katalog (TZ 5). Har bir filtr — bitta WHERE sharti; berilmaganlari qo'shilmaydi."""
        query = (
            select(Listing)
            .join(User, Listing.owner_id == User.id)
            .where(Listing.status == S.ACTIVE, _owner_is_active())
            # Kartochkaga o'yinlar, jihozlar va egasi kerak emas — ularni yuklamaymiz.
            # raiseload: kimdir keyin kartochkaga shu maydonni qo'shsa, jim bo'sh qiymat emas,
            # aniq xato chiqadi — "nega o'yinlar ro'yxati bo'sh?" degan sirli bug bo'lmaydi.
            .options(raiseload(Listing.games), raiseload(Listing.accessories), raiseload(Listing.owner))
        )
        if f.q:
            pattern = f"%{_escape_like(f.q)}%"
            query = query.where(or_(Listing.title.ilike(pattern, escape="\\"),
                                    Listing.description.ilike(pattern, escape="\\")))
        if f.city_id:
            query = query.where(Listing.city_id == f.city_id)
        if f.district_id:
            query = query.where(Listing.district_id == f.district_id)
        if f.console_model:
            query = query.where(Listing.console_model.in_(f.console_model))  # "PS5 YOKI PS5 Slim"
        if f.condition:
            query = query.where(Listing.condition.in_(f.condition))
        if f.min_price is not None:
            query = query.where(Listing.daily_price >= f.min_price)
        if f.max_price is not None:
            query = query.where(Listing.daily_price <= f.max_price)
        if f.max_deposit is not None:
            query = query.where(Listing.deposit_amount <= f.max_deposit)
        if f.delivery is not None:
            query = query.where(Listing.delivery_available.is_(f.delivery))
        if f.pickup is not None:
            query = query.where(Listing.pickup_available.is_(f.pickup))
        if f.min_controllers is not None:
            query = query.where(Listing.controllers_count >= f.min_controllers)
        if f.min_rating is not None:
            query = query.where(Listing.rating_avg >= f.min_rating)
        if f.rental_days:
            busy = select(BusyDay.day).where(BusyDay.listing_id == Listing.id,
                                             BusyDay.day.between(f.start_date, f.end_date))
            query = query.where(
                # NOT EXISTS: oraliqda BIRORTA ham band kun bo'lmasin.
                ~busy.exists(),
                # Ijara muddati host shartlariga mos kelsin (TZ 8.4: minimal/maksimal muddat).
                Listing.min_rental_days <= f.rental_days,
                or_(Listing.max_rental_days.is_(None), Listing.max_rental_days >= f.rental_days),
            )
        return await _paginate(self.db, query.order_by(*SORTS[f.sort]), page)

    async def get_public(self, slug: str) -> Listing:
        listing = await self.db.scalar(select(Listing).where(Listing.slug == slug))
        # Mavjud, lekin ACTIVE bo'lmagan e'lon ham "topilmadi": DRAFT yoki rad
        # etilgan e'lonning bor-yo'qligi begonalarga oshkor bo'lmasin.
        if listing is None or listing.status != S.ACTIVE or not listing.owner.is_active:
            raise ListingNotFound("E'lon topilmadi")
        return listing

    # ============================================================ host

    async def list_own(self, owner: User, page: PageParams, status: ListingStatus | None = None):
        query = select(Listing).where(Listing.owner_id == owner.id)
        if status:
            query = query.where(Listing.status == status)
        else:
            # Arxivlangan (o'chirilgan) e'lonlar standart ro'yxatda ko'rinmaydi.
            query = query.where(Listing.status != S.ARCHIVED)
        return await _paginate(self.db, query.order_by(Listing.created_at.desc(), Listing.id), page)

    async def get_own(self, owner: User, listing_id: uuid.UUID, *, lock: bool = False) -> Listing:
        query = select(Listing).where(Listing.id == listing_id, Listing.owner_id == owner.id)
        listing = await self.db.scalar(self._locked(query) if lock else query)
        if listing is None:
            raise ListingNotFound("E'lon topilmadi")
        return listing

    async def create(self, owner: User, data: ListingCreateIn) -> Listing:
        await LocationService(self.db).ensure_city_district(data.city_id, data.district_id)
        fields = data.model_dump(exclude={"games", "accessories"})
        listing = Listing(owner_id=owner.id, slug=unique_slug(data.title), status=S.DRAFT, **fields)
        listing.games = self._items(ListingGame, data.games)
        listing.accessories = self._items(ListingAccessory, data.accessories)
        self._check_consistent(listing)
        self.db.add(listing)
        await self.db.commit()
        return await self._reload(listing)

    async def update(self, owner: User, listing_id: uuid.UUID, data: ListingUpdateIn) -> Listing:
        listing = await self.get_own(owner, listing_id, lock=True)
        if listing.status not in EDITABLE:
            raise ListingStatusConflict(self._status_message(listing, "tahrirlab"))

        changes: dict[str, Any] = data.model_dump(exclude_unset=True)
        # Shahar o'zgarib, tuman yuborilmasa — eski tuman endi boshqa shaharniki. Tozalaymiz.
        if "city_id" in changes and "district_id" not in changes and changes["city_id"] != listing.city_id:
            changes["district_id"] = None
        if "city_id" in changes or "district_id" in changes:
            await LocationService(self.db).ensure_city_district(
                changes.get("city_id", listing.city_id), changes.get("district_id", listing.district_id)
            )

        content_changed = False
        for name, value in changes.items():
            if name == "games":
                old = [g.name for g in listing.games]
                listing.games = self._items(ListingGame, value)
            elif name == "accessories":
                old = [a.name for a in listing.accessories]
                listing.accessories = self._items(ListingAccessory, value)
            else:
                old = getattr(listing, name)
                setattr(listing, name, value)
            if name in CONTENT_FIELDS and old != value:
                content_changed = True

        self._check_consistent(listing)
        if content_changed:
            self._back_to_moderation(listing)

        await self.db.commit()
        return await self._reload(listing)

    async def submit(self, owner: User, listing_id: uuid.UUID) -> Listing:
        listing = await self.get_own(owner, listing_id, lock=True)
        self._require_status(listing, {S.DRAFT, S.REJECTED}, "moderatsiyaga yuborib")
        self._check_ready(listing)
        listing.status = S.PENDING_MODERATION
        listing.submitted_at = datetime.now(UTC)
        await self.db.commit()
        return await self._reload(listing)

    async def pause(self, owner: User, listing_id: uuid.UUID) -> Listing:
        listing = await self.get_own(owner, listing_id, lock=True)
        self._require_status(listing, {S.ACTIVE}, "pauza qilib")
        listing.status = S.PAUSED
        await self.db.commit()
        return await self._reload(listing)

    async def resume(self, owner: User, listing_id: uuid.UUID) -> Listing:
        listing = await self.get_own(owner, listing_id, lock=True)
        self._require_status(listing, {S.PAUSED}, "qayta faollashtirib")
        # Qayta moderatsiya shart emas: pauzada mazmun o'zgarmagan
        # (o'zgarsa, update() uni allaqachon PENDING_MODERATION ga o'tkazgan).
        listing.status = S.ACTIVE
        await self.db.commit()
        return await self._reload(listing)

    async def archive(self, owner: User, listing_id: uuid.UUID, ip: str | None) -> None:
        """DELETE: qator o'chirilmaydi (soft delete). Kelajakdagi bronlar tarixi unga bog'liq.

        Faol yoki kelgusi bronlari bor e'lonni o'chirib bo'lmaydi: renter'lar
        to'lagan yoki javob kutayotgan bo'lishi mumkin.
        """
        listing = await self.get_own(owner, listing_id, lock=True)
        if listing.status == S.ARCHIVED:
            raise ListingStatusConflict("E'lon allaqachon o'chirilgan")
        if await self.db.scalar(select(live_bookings_exist(listing.id))):
            raise Conflict("E'londa faol bronlar bor. Avval ularni yakunlang yoki bekor qiling",
                           code="LISTING_HAS_BOOKINGS")
        before = listing.status
        listing.status = S.ARCHIVED
        listing.archived_at = datetime.now(UTC)
        record(self.db, actor_id=owner.id, action="listing.archive", entity_type="listing",
               entity_id=listing.id, data={"before": before}, ip_address=ip)
        await self.db.commit()

    # ============================================================ rasmlar (TZ 8.2)

    async def add_image(self, owner: User, listing_id: uuid.UUID, raw: bytes) -> Listing:
        # 1) Arzon tekshiruvlar — og'ir ishdan oldin.
        listing = await self.get_own(owner, listing_id)
        self._require_status(listing, EDITABLE, "o'zgartirib")
        if len(raw) > self.settings.listing_image_max_mb * 1024 * 1024:
            raise ImageTooLarge(f"Rasm hajmi {self.settings.listing_image_max_mb} MB dan oshmasin")

        # 2) Og'ir CPU ishi alohida thread'da va DB qulfi ushlanMAgan holda:
        #    rasm 1-2 soniya qayta ishlansa, shu vaqt davomida e'lon qatori bloklanib turmaydi.
        image = await asyncio.to_thread(process_image, raw, self.settings.listing_image_max_side)

        # 3) Qulf ostida qayta tekshirish: parallel ikkita yuklash 10 ta chegarani buzolmasin.
        listing = await self.get_own(owner, listing_id, lock=True)
        self._require_status(listing, EDITABLE, "o'zgartirib")
        if len(listing.images) >= self.settings.listing_max_images:
            raise Conflict(f"Ko'pi bilan {self.settings.listing_max_images} ta rasm", code="TOO_MANY_IMAGES")

        key = f"listings/{listing.id}/{uuid.uuid4().hex}.webp"
        # 4) Tartib: avval fayl, keyin baza. Baza commit'i yiqilsa — faylni tozalaymiz.
        #    (Teskari tartibda bazada "fayli yo'q rasm" — buzilgan rasm qolib ketishi mumkin edi.)
        await self.storage.save(key, image.data, "image/webp")
        try:
            listing.images.append(ListingImage(
                storage_key=key, width=image.width, height=image.height,
                size_bytes=len(image.data), sort_order=len(listing.images),
            ))
            self._back_to_moderation(listing)
            await self.db.commit()
        except BaseException:
            await self.db.rollback()
            await self.storage.delete(key)
            raise
        return await self._reload(listing)

    async def delete_image(self, owner: User, listing_id: uuid.UUID, image_id: uuid.UUID) -> Listing:
        listing = await self.get_own(owner, listing_id, lock=True)
        self._require_status(listing, EDITABLE, "o'zgartirib")
        image = next((i for i in listing.images if i.id == image_id), None)
        if image is None:
            raise ImageNotFound("Rasm topilmadi")
        if len(listing.images) == 1 and listing.status in {S.ACTIVE, S.PAUSED}:
            raise Conflict("Katalogdagi e'lonning oxirgi rasmini o'chirib bo'lmaydi. Avval yangisini qo'shing",
                           code="LAST_IMAGE")
        listing.images.remove(image)  # delete-orphan → qator o'chadi
        self._renumber(listing.images)
        await self.db.commit()
        # Tartib: avval baza, keyin fayl. Fayl o'chmay qolsa — shunchaki keraksiz fayl
        # (zarari yo'q, keyin tozalash mumkin). Teskarisida bazada "fayli yo'q rasm" qolardi.
        await self.storage.delete(image.storage_key)
        return await self._reload(listing)

    async def reorder_images(self, owner: User, listing_id: uuid.UUID, image_ids: list[uuid.UUID]) -> Listing:
        """Yangi tartib: ro'yxatdagi birinchi rasm — asosiy. Moderatsiya shart emas (rasmlar o'sha-o'sha)."""
        listing = await self.get_own(owner, listing_id, lock=True)
        self._require_status(listing, EDITABLE, "o'zgartirib")
        by_id = {i.id: i for i in listing.images}
        # Aynan mavjud rasmlarning hammasi, har biri bir martadan — aks holda tartib noaniq.
        if len(image_ids) != len(by_id) or set(image_ids) != set(by_id):
            raise AppError("Ro'yxatda e'lonning barcha rasmlari bir martadan bo'lishi kerak",
                           code="INVALID_IMAGE_ORDER")
        for position, image_id in enumerate(image_ids):
            by_id[image_id].sort_order = position
        await self.db.commit()
        return await self._reload(listing)

    # ============================================================ admin (moderatsiya)

    async def list_for_admin(self, page: PageParams, status: ListingStatus | None = None,
                             owner_id: uuid.UUID | None = None):
        query = select(Listing)
        if status:
            query = query.where(Listing.status == status)
        if owner_id:
            query = query.where(Listing.owner_id == owner_id)
        if status == S.PENDING_MODERATION:
            # Navbat: birinchi yuborilgan birinchi ko'rib chiqiladi (FIFO).
            query = query.order_by(Listing.submitted_at.asc(), Listing.id)
        else:
            query = query.order_by(Listing.created_at.desc(), Listing.id)
        return await _paginate(self.db, query, page)

    async def get_for_admin(self, listing_id: uuid.UUID, *, lock: bool = False) -> Listing:
        query = select(Listing).where(Listing.id == listing_id)
        listing = await self.db.scalar(self._locked(query) if lock else query)
        if listing is None:
            raise ListingNotFound("E'lon topilmadi")
        return listing

    async def approve(self, actor: User, listing_id: uuid.UUID, ip: str | None) -> Listing:
        listing = await self.get_for_admin(listing_id, lock=True)
        forbid_own_case(actor.id, listing.owner_id, what="e'lon")
        self._require_status(listing, {S.PENDING_MODERATION}, "tasdiqlab")
        listing.status = S.ACTIVE
        listing.rejection_reason = None
        listing.published_at = listing.published_at or datetime.now(UTC)
        record(self.db, actor_id=actor.id, action="listing.approve", entity_type="listing",
               entity_id=listing.id, ip_address=ip)
        await self.db.commit()
        return await self._reload(listing)

    async def reject(self, actor: User, listing_id: uuid.UUID, reason: str, ip: str | None) -> Listing:
        listing = await self.get_for_admin(listing_id, lock=True)
        forbid_own_case(actor.id, listing.owner_id, what="e'lon")
        self._require_status(listing, {S.PENDING_MODERATION}, "rad etib")
        listing.status = S.REJECTED
        listing.rejection_reason = reason  # host nimani tuzatishni bilishi uchun (TZ 16.3)
        record(self.db, actor_id=actor.id, action="listing.reject", entity_type="listing",
               entity_id=listing.id, data={"reason": reason}, ip_address=ip)
        await self.db.commit()
        return await self._reload(listing)

    async def hide(self, actor: User, listing_id: uuid.UUID, reason: str, ip: str | None) -> Listing:
        """TZ 16.3 "E'lonni yashirish". Faol bronlar davom etadi, yangilari qabul qilinmaydi
        (barcha ochiq tekshiruvlar `status == ACTIVE` bo'yicha — HIDDEN avtomatik chiqib ketadi)."""
        listing = await self.get_for_admin(listing_id, lock=True)
        forbid_own_case(actor.id, listing.owner_id, what="e'lon")
        self._require_status(listing, {S.ACTIVE, S.PAUSED}, "yashirib")
        listing.status = S.HIDDEN
        listing.rejection_reason = reason  # host sababini ko'radi
        record(self.db, actor_id=actor.id, action="listing.hide", entity_type="listing",
               entity_id=listing.id, data={"reason": reason}, ip_address=ip)
        await self.db.commit()
        return await self._reload(listing)

    async def unhide(self, actor: User, listing_id: uuid.UUID, ip: str | None) -> Listing:
        listing = await self.get_for_admin(listing_id, lock=True)
        forbid_own_case(actor.id, listing.owner_id, what="e'lon")
        self._require_status(listing, {S.HIDDEN}, "qayta ochib")
        listing.status = S.ACTIVE
        listing.rejection_reason = None
        record(self.db, actor_id=actor.id, action="listing.unhide", entity_type="listing",
               entity_id=listing.id, ip_address=ip)
        await self.db.commit()
        return await self._reload(listing)

    # ============================================================ yordamchilar

    @staticmethod
    def _locked(query: Select) -> Select:
        # populate_existing: sessiyada eski nusxa bo'lsa ham, qulflangandan
        # keyingi YANGI qiymatlar o'qilsin.
        return query.with_for_update(of=Listing).execution_options(populate_existing=True)

    async def _reload(self, listing: Listing) -> Listing:
        # Commit'dan keyin updated_at kabi DB qo'ygan qiymatlarni va bog'liq obyektlarni yangilash.
        await self.db.refresh(listing)
        return listing

    def _back_to_moderation(self, listing: Listing) -> None:
        """Katalogdagi (yoki pauzadagi) e'lon mazmuni o'zgardi — qayta tekshiruvga."""
        if listing.status in {S.ACTIVE, S.PAUSED}:
            self._check_ready(listing)
            listing.status = S.PENDING_MODERATION
            listing.submitted_at = datetime.now(UTC)

    @staticmethod
    def _renumber(images: list[ListingImage]) -> None:
        for position, image in enumerate(sorted(images, key=lambda i: i.sort_order)):
            image.sort_order = position

    @staticmethod
    def _items(model, names: list[str]):
        return [model(name=name, sort_order=i) for i, name in enumerate(names)]

    @staticmethod
    def _status_message(listing: Listing, action: str) -> str:
        return f"{listing.status} holatidagi e'lonni {action} bo'lmaydi"

    def _require_status(self, listing: Listing, allowed: set[ListingStatus], action: str) -> None:
        if listing.status not in allowed:
            raise ListingStatusConflict(self._status_message(listing, action))

    @staticmethod
    def _check_consistent(listing: Listing) -> None:
        """Har saqlashda (qoralamada ham) bajarilishi shart bo'lgan qoidalar."""
        if listing.max_rental_days is not None and listing.max_rental_days < listing.min_rental_days:
            raise AppError("Maksimal muddat minimaldan kam bo'lmasin", code="INVALID_RENTAL_DAYS")
        if listing.delivery_available and listing.delivery_price is None:
            raise AppError("Yetkazib berish narxini kiriting (bepul bo'lsa — 0)", code="DELIVERY_PRICE_REQUIRED")

    @staticmethod
    def _check_ready(listing: Listing) -> None:
        """Moderatsiyaga yuborishdan oldin: e'lon to'liq to'ldirilganmi.

        Qoralama chala bo'lishi mumkin (host bosqichma-bosqich to'ldiradi, TZ 8),
        lekin admin ko'radigan va katalogga chiqadigan e'lon to'liq bo'lishi shart.
        """
        problems = []
        if len(listing.description or "") < MIN_DESCRIPTION:
            problems.append(f"tavsif kamida {MIN_DESCRIPTION} belgi")
        if not (listing.pickup_available or listing.delivery_available):
            problems.append("olib ketish yoki yetkazib berishdan kamida bittasi")
        if listing.pickup_available and not listing.pickup_address:
            problems.append("olib ketish manzili")
        if not listing.images:
            problems.append("kamida bitta rasm")
        if problems:
            raise ListingIncomplete("E'lon to'liq emas: " + ", ".join(problems))
