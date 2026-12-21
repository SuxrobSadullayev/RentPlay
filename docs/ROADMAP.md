# RentPlay — Backend o'quv yo'l xaritasi (Python + FastAPI)

TZ (`docs/TZ.md`) backend uchun NestJS'ni ko'rsatadi. Biz uni **FastAPI** bilan
quramiz — arxitektura, DB, biznes qoidalar TZ'dagidek qoladi.

## Stek moslashuvi

| TZ (NestJS)        | Bizda (Python)                     | Nima uchun kerak                  |
|--------------------|------------------------------------|-----------------------------------|
| NestJS             | FastAPI                            | HTTP API                          |
| Prisma ORM         | SQLAlchemy 2.0                     | Python obyektlari ↔ DB jadvallar  |
| Prisma migrate     | Alembic                            | DB sxemasini versiyalash          |
| class-validator    | Pydantic v2                        | Kirish/chiqish ma'lumotlarini tekshirish |
| PostgreSQL         | PostgreSQL                         | Asosiy baza                       |
| Redis + BullMQ     | Redis + ARQ (yoki Celery)          | Fon vazifalari (EXPIRED, SMS)     |
| Jest               | pytest + httpx                     | Testlar                           |

## Bosqichlar

Har bir bosqich: **tushuncha → kod → test → commit**.

- [x] **0. Muhit** — venv, FastAPI, birinchi endpoint (`/api/v1/health`)
- [x] **1. Loyiha tuzilmasi** — modullar (routers/services/models/schemas), config, `.env`
- [x] **2. Ma'lumotlar bazasi** — PostgreSQL, SQLAlchemy, Alembic, birinchi migratsiya (`users`, `user_roles`)
- [x] **3. Users + Auth** — ro'yxatdan o'tish, telefon OTP, parol hash, JWT access/refresh
  - ⏳ Login (parol) rate limiting — Redis bilan, 15-bosqichda (TZ 7.4)
  - ⏳ Haqiqiy SMS provayder (Eskiz.uz) — hozir kod terminalga chiqadi
- [x] **4. Rollar va ruxsatlar** — profil, Host bo'lish, sessiyalar, admin: foydalanuvchilar/bloklash/rollar, audit log, CLI
  - ⏳ Shaxsni tasdiqlash (pasport, `verification_requests`) — 6-bosqichda, fayl yuklash bilan birga
- [x] **5. Locations** — viloyat / shahar / tuman, o'zbek+rus nomlari, `seed-locations` buyrug'i
  - ⏳ Toshkentdan boshqa shaharlar tumanlari — kerak bo'lganda `locations/data.py` ga qo'shiladi
  - ⏳ Admin orqali joylashuvlarni boshqarish — 14-bosqichda
- [x] **6. Listings** — e'lon CRUD, rasmlar, statuslar, admin moderatsiyasi
  - ⏳ S3 storage — deploy bosqichida (hozir lokal disk, `core/storage.py`)
  - ⏳ Admin e'lonni yashirishi (TZ 16.3) — 14-bosqichda
- [x] **7. Catalog / Search** — filtrlash, saralash, pagination, indekslar
  - ⏳ Reyting — 13-bosqichda; "eng ko'p bron" — 9-bosqichda
- [x] **8. Availability** — band sanalar, overlap'ni DB darajasida taqiqlash (PRIMARY KEY (listing_id, day)), katalog sana filtri
- [x] **9. Bookings** — status mashinasi (state machine), host tasdig'i, EXPIRED, narx snapshot'i, booking_events
  - ⏳ To'lovdan keyin bekor qilish va pul qaytarish siyosati — 10-bosqichda
  - ⏳ Fon vazifalari (Redis + ARQ) — hozircha "dangasa" muddat + `expire-bookings` CLI
- [x] **10. Payments** — Payme Merchant API, Basic Auth, idempotency, ikki tomonlama daftar (ledger), qaytarish
  - ⏳ To'lovdan keyin bekor qilish siyosati (TZ 9.5), host'ga pul o'tkazish (payout), Click
- [x] **11. Handover / Deposit / Return** — dalolatnomalar (rasm + komplektatsiya), ikki tomon tasdig'i, kechikish, depozit qaydlari, 48 soatda avtomatik yakunlash
  - ⏳ Dalolatnoma rasmlarini yopiq saqlash (signed URL) — deploy bosqichida
  - ⏳ Erta qaytarilganda qolgan kunlarni bo'shatish
- [x] **12. Messaging** — chat (WebSocket): bron bo'yicha suhbat, kontaktlarni yashirish, o'qilgan holati, spam cheklovi, rasm, shikoyat, admin audit
  - ⏳ Redis Pub/Sub (bir nechta worker uchun) va logout'da ochiq WebSocket'ni yopish — 15-bosqich
- [x] **13. Reviews, Disputes, Notifications** — ikki tomonlama yopiq sharhlar va reyting, nizolar (dalil, admin qarori, depozit), sayt ichidagi bildirishnomalar + eslatmalar, `cli tick`
  - ⏳ SMS / Telegram / email kanallari (ARQ navbati) — 15-bosqich
  - ⏳ Pulni haqiqatan qaytarish (REFUND_PENDING → REFUNDED) — 14-bosqich (admin qo'lda)
- [x] **14. Admin API, audit log** — dashboard (ledger bo'yicha), bronlar, to'lovlar (provayder almashinuvi bilan), qo'lda pul qaytarish, e'lonni yashirish, chat shikoyatlari navbati
  - ⏳ Komissiyani bazadan sozlash, CMS (banner, FAQ) — keyinroq
- [x] **15. Testlar, xavfsizlik, Docker, deploy** — yopiq fayllar (imzolangan havola), WebSocket sessiya nazorati, xavfsizlik sarlavhalari, Redis (rate limit, Pub/Sub), Eskiz SMS, production sozlamalari himoyasi, Dockerfile + compose + nginx + DEPLOY.md
  - ⏳ Docker fayllarini staging serverda build qilib sinash (bu kompyuterda Docker yo'q)
  - ⏳ S3, ARQ navbati, monitoring

Frontend (Next.js) — backend API tayyor bo'lgach alohida bosqichda.

## Ishga tushirish

```bash
docker compose up -d               # PostgreSQL (port 5433); Docker'siz: ./scripts/db.sh start
cd backend
source .venv/bin/activate
pip install -r requirements-dev.txt    # faqat birinchi marta
cp .env.example .env               # faqat birinchi marta
alembic upgrade head               # DB sxemasini oxirgi versiyaga keltirish
python -m app.cli seed-locations   # viloyat/shahar/tuman ro'yxati
uvicorn app.main:app --reload      # http://127.0.0.1:8000/docs
pytest                             # testlar
```

Bazaga qo'lda kirish: `./scripts/db.sh psql`.

Birinchi super admin (serverda): `python -m app.cli create-superadmin --phone +998... --first-name ... --last-name ...` To'xtatish: `./scripts/db.sh stop`.

## Auth oqimi (qisqacha)

| Maqsad | Qadamlar |
|---|---|
| Ro'yxatdan o'tish | `POST /auth/send-otp` (REGISTER) → `POST /auth/register` |
| Kirish (OTP) | `POST /auth/send-otp` (LOGIN) → `POST /auth/verify-otp` |
| Kirish (parol) | `POST /auth/login` |
| Parolni tiklash | `POST /auth/send-otp` (RESET_PASSWORD) → `POST /auth/reset-password` |
| Token yangilash | `POST /auth/refresh` (har safar yangi refresh token) |
| Chiqish | `POST /auth/logout` |

Development'da SMS kod uvicorn terminaliga `[DEV SMS]` bilan chiqadi.

## Eslatma: lokal PostgreSQL

Bu kompyuterda Docker yo'q, shuning uchun PostgreSQL `pgserver` pip paketi
ichidagi binary fayllardan ishlaydi. Unda `btree_gist` kengaytmasi yo'q:
bron sanalari to'qnashuvi 8-bosqichda `SELECT ... FOR UPDATE` bilan
himoyalanadi, production'da esa qo'shimcha ravishda EXCLUDE constraint qo'yiladi.
