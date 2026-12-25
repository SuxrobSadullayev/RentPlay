"""Server uchun boshqaruv buyruqlari.

"Tovuq va tuxum" muammosi: adminni faqat super admin tayinlaydi, lekin
eng birinchi super adminni kim tayinlaydi? API orqali emas — aks holda
bu xavfli teshik bo'lardi. Faqat serverga kirish huquqi bor odam (SSH)
shu buyruqni ishga tushira oladi:

    python -m app.cli create-superadmin --phone +998901234567 \\
        --first-name Suxrob --last-name Sadullayev

Foydalanuvchi mavjud bo'lsa, unga SUPER_ADMIN roli qo'shiladi; bo'lmasa,
yangi akkaunt yaratiladi va parol terminalda (ko'rinmas holda) so'raladi.

Joylashuvlar ma'lumotnomasini (viloyat/shahar/tuman) bazaga yozish:

    python -m app.cli seed-locations

Bu buyruqni har deploy'da ishga tushirish xavfsiz: mavjud qatorlar
yangilanadi, yangilari qo'shiladi, hech narsa o'chirilmaydi.

Telegram bot (raqamni ulash, kodlar va xabarnomalar; bitta nusxada, to'xtovsiz ishlaydi):

    python -m app.cli telegram-bot
"""

import argparse
import asyncio
import getpass
import logging
import sys
from datetime import UTC, datetime

from sqlalchemy import select

from app.core.database import SessionLocal
from app.core.phone import normalize_uz_phone
from app.core.security import hash_password
from app.modules.audit.service import record
from app.modules.locations.service import seed_locations
from app.modules.users.models import Role, User, UserRole


async def create_superadmin(phone: str, first_name: str | None, last_name: str | None, password: str | None) -> str:
    async with SessionLocal() as db:
        user = await db.scalar(select(User).where(User.phone == phone))
        if user is None:
            if not (first_name and last_name):
                raise SystemExit("Yangi foydalanuvchi uchun --first-name va --last-name kerak")
            if password is None:
                password = getpass.getpass("Parol (kamida 8 belgi): ")
                if password != getpass.getpass("Parolni takrorlang: "):
                    raise SystemExit("Parollar mos emas")
            if len(password) < 8:
                raise SystemExit("Parol kamida 8 belgi bo'lishi kerak")
            now = datetime.now(UTC)
            user = User(
                phone=phone,
                first_name=first_name,
                last_name=last_name,
                password_hash=hash_password(password),
                terms_accepted_at=now,
                roles=[UserRole(role=Role.RENTER)],
            )
            db.add(user)
            await db.flush()
            result = "yaratildi"
        else:
            result = "mavjud foydalanuvchiga rol qo'shildi"

        if user.has_role(Role.SUPER_ADMIN):
            return "allaqachon super admin"
        user.roles.append(UserRole(role=Role.SUPER_ADMIN))
        record(db, actor_id=None, action="role.grant", entity_type="user", entity_id=user.id,
               data={"role": Role.SUPER_ADMIN, "via": "cli"})
        await db.commit()
        return result


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("create-superadmin", help="Super admin yaratish yoki tayinlash")
    p.add_argument("--phone", required=True)
    p.add_argument("--first-name")
    p.add_argument("--last-name")
    p.add_argument("--password", help="Faqat avtomatlashtirish uchun; odatda so'ralgani ma'qul")
    sub.add_parser("seed-locations", help="Viloyat/shahar/tuman ma'lumotnomasini yozish")
    sub.add_parser("expire-bookings", help="Muddati o'tgan bronlarni yopish")
    sub.add_parser("tick", help="Barcha davriy ishlar: muddatlar, sharhlarni ochish, eslatmalar (cron: har 5 daqiqada)")
    sub.add_parser("telegram-bot", help="Telegram bot: raqamni ulash, kodlar va xabarnomalar (bitta nusxada ishlaydi)")
    args = parser.parse_args(argv)

    if args.command == "create-superadmin":
        try:
            phone = normalize_uz_phone(args.phone)
        except ValueError as e:
            raise SystemExit(str(e))
        result = asyncio.run(create_superadmin(phone, args.first_name, args.last_name, args.password))
        print(f"{phone}: {result}")
    elif args.command == "seed-locations":
        created = asyncio.run(_seed_locations())
        print("Qo'shildi: " + ", ".join(f"{k}={v}" for k, v in created.items()))
    elif args.command == "expire-bookings":
        print(f"Yopildi: {asyncio.run(_expire_bookings())} ta bron")
    elif args.command == "tick":
        print(", ".join(f"{k}={v}" for k, v in asyncio.run(_tick()).items()))
    elif args.command == "telegram-bot":
        from app.modules.telegram.worker import run

        logging.basicConfig(level=logging.WARNING, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
        asyncio.run(run())


async def _expire_bookings() -> int:
    from app.modules.bookings.service import BookingService

    async with SessionLocal() as db:
        return await BookingService(db).expire_all()


async def _tick() -> dict[str, int]:
    """Bitta cron qatori hamma davriy ishni bajaradi. Har biri idempotent — qayta ishga tushirish xavfsiz.
    Keyinchalik (Redis + ARQ) shu funksiyalar navbatdagi vazifalarga aylanadi."""
    from app.modules.bookings.service import BookingService
    from app.modules.notifications.service import send_reminders
    from app.modules.payouts.service import remind_cards
    from app.modules.reviews.service import publish_due

    async with SessionLocal() as db:
        expired = await BookingService(db).expire_all()
        published = await publish_due(db)
        await db.commit()
        reminders = await send_reminders(db) + await remind_cards(db)
    return {"bookings_closed": expired, "reviews_published": published, "reminders": reminders}


async def _seed_locations() -> dict[str, int]:
    async with SessionLocal() as db:
        return await seed_locations(db)


if __name__ == "__main__":
    main(sys.argv[1:])
