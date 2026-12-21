"""E'lonlar: yaratish, tahrirlash, holatlar (state machine) va moderatsiya.

Holatlar orasidagi o'tishlar (TZ 8.7, 16.3):

    DRAFT ──submit──► PENDING_MODERATION ──approve──► ACTIVE ◄──resume── PAUSED
      ▲                  │                          │  └──pause──────────►┘
      │                reject                       │
      └─(tahrir)── REJECTED ──submit──► ...         └─ mazmun tahriri → PENDING_MODERATION
    istalgan holat (ARCHIVED'dan tashqari) ──archive──► ARCHIVED (yakuniy)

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
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import Select, and_, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import AppError, Conflict, NotFound
from app.core.pagination import PageParams
from app.core.slug import unique_slug
from app.modules.audit.service import record
from app.modules.listings.models import Listing, ListingAccessory, ListingGame, ListingStatus
from app.modules.listings.schemas import ListingCreateIn, ListingUpdateIn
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
    def __init__(self, session: AsyncSession):
        self.db = session

    # ============================================================ ommaviy

    async def list_public(self, page: PageParams, city_id: uuid.UUID | None = None):
        """Katalogning eng oddiy ko'rinishi. To'liq filtrlar — 7-bosqichda."""
        query = (
            select(Listing)
            .join(User, Listing.owner_id == User.id)
            .where(Listing.status == S.ACTIVE, _owner_is_active())
            .order_by(Listing.published_at.desc(), Listing.id)
        )
        if city_id:
            query = query.where(Listing.city_id == city_id)
        return await _paginate(self.db, query, page)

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
        if content_changed and listing.status in {S.ACTIVE, S.PAUSED}:
            self._check_ready(listing)
            listing.status = S.PENDING_MODERATION
            listing.submitted_at = datetime.now(UTC)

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

        TODO (9-bosqich): faol yoki kelgusi bronlari bor e'lonni arxivlashni taqiqlash.
        """
        listing = await self.get_own(owner, listing_id, lock=True)
        if listing.status == S.ARCHIVED:
            raise ListingStatusConflict("E'lon allaqachon o'chirilgan")
        before = listing.status
        listing.status = S.ARCHIVED
        listing.archived_at = datetime.now(UTC)
        record(self.db, actor_id=owner.id, action="listing.archive", entity_type="listing",
               entity_id=listing.id, data={"before": before}, ip_address=ip)
        await self.db.commit()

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
        self._require_status(listing, {S.PENDING_MODERATION}, "rad etib")
        listing.status = S.REJECTED
        listing.rejection_reason = reason  # host nimani tuzatishni bilishi uchun (TZ 16.3)
        record(self.db, actor_id=actor.id, action="listing.reject", entity_type="listing",
               entity_id=listing.id, data={"reason": reason}, ip_address=ip)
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
        # TODO (6b): kamida bitta rasm.
        if problems:
            raise ListingIncomplete("E'lon to'liq emas: " + ", ".join(problems))
