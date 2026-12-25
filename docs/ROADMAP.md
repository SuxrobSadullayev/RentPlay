# RentPlay — o'quv yo'l xaritasi (backend: FastAPI, frontend: Next.js)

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
  - ✅ To'lovdan keyin bekor qilish va pul qaytarish siyosati (2026-12-25, LAUNCH P0-1)
  - ⏳ Fon vazifalari (Redis + ARQ) — hozircha "dangasa" muddat + `expire-bookings` CLI
- [x] **10. Payments** — Payme Merchant API, Basic Auth, idempotency, ikki tomonlama daftar (ledger), qaytarish
  - ✅ Bekor qilishda qisman/to'liq qaytarish, `REFUND_PAYABLE` hisobi (2026-12-25, LAUNCH P0-1)
  - ✅ Host'ga pul o'tkazishni qayd qilish (payout, 2026-12-25, LAUNCH P0-2)
  - ⏳ Click
- [x] **11. Handover / Deposit / Return** — dalolatnomalar (rasm + komplektatsiya), ikki tomon tasdig'i, kechikish, depozit qaydlari, 48 soatda avtomatik yakunlash
  - ⏳ Dalolatnoma rasmlarini yopiq saqlash (signed URL) — deploy bosqichida
  - ⏳ Erta qaytarilganda qolgan kunlarni bo'shatish
- [x] **12. Messaging** — chat (WebSocket): bron bo'yicha suhbat, kontaktlarni yashirish, o'qilgan holati, spam cheklovi, rasm, shikoyat, admin audit
  - ⏳ Redis Pub/Sub (bir nechta worker uchun) va logout'da ochiq WebSocket'ni yopish — 15-bosqich
- [x] **13. Reviews, Disputes, Notifications** — ikki tomonlama yopiq sharhlar va reyting, nizolar (dalil, admin qarori, depozit), sayt ichidagi bildirishnomalar + eslatmalar, `cli tick`
  - ✅ Telegram bot (2026-12-23): raqamni botda «Raqamni yuborish» bilan ulash; tasdiqlash kodlari va barcha
    xabarnomalar botga (`telegram` servisi, `notifications` = outbox, `telegram_sent_at`)
  - ⏳ email kanali
  - ⏳ Pulni haqiqatan qaytarish (REFUND_PENDING → REFUNDED) — 14-bosqich (admin qo'lda)
- [x] **14. Admin API, audit log** — dashboard (ledger bo'yicha), bronlar, to'lovlar (provayder almashinuvi bilan), qo'lda pul qaytarish, e'lonni yashirish, chat shikoyatlari navbati
  - ⏳ Komissiyani bazadan sozlash, CMS (banner, FAQ) — keyinroq
- [x] **15. Testlar, xavfsizlik, Docker, deploy** — yopiq fayllar (imzolangan havola), WebSocket sessiya nazorati, xavfsizlik sarlavhalari, Redis (rate limit, Pub/Sub), Eskiz SMS, production sozlamalari himoyasi, Dockerfile + compose + nginx + DEPLOY.md
  - ✅ OTP so'rovlariga IP limiti va kunlik SMS byudjeti (2026-12-25, LAUNCH P0-3)
  - ⏳ Docker fayllarini staging serverda build qilib sinash (bu kompyuterda Docker yo'q)
  - ⏳ S3, ARQ navbati, monitoring

## Frontend (Next.js) bosqichlari

Stek (TZ 18.1): Next.js 16 (App Router, Cache Components) · TypeScript strict · Tailwind CSS 4 · shadcn/ui (Base UI) ·
React Hook Form + Zod · TanStack Query · openapi-fetch (turlar backend OpenAPI'dan) · Vitest.
Tillar: `/uz/...` (asosiy) va `/ru/...` — o'z lug'atlarimiz (`src/i18n`), kutubxonasiz.

- [x] **F0. Asos** — loyiha, dizayn tokenlari (TZ 20.2), uz/ru marshrutlar + `proxy.ts`, API klient va turlar, Header/Footer, bosh sahifa, 404/xato sahifalari
- [x] **F1. Auth** (TZ 7) — ro'yxatdan o'tish (OTP), kirish (OTP/parol), parolni tiklash, hisob sahifasi (profil, parol, sessiyalar), chiqish; tokenlar httpOnly cookie'da (BFF), refresh poygasidan himoya, CSRF tekshiruvi
  - ⏳ Telefon raqamini almashtirish (backend'da hali yo'q), shartlar sahifasiga havola (F2)
- [x] **F2. Ochiq sahifalar** (TZ 4–6) — katalog (filtrlar URL'da, saralash, sahifalash, bo'sh holat), e'lon sahifasi (galereya + to'liq ekran, band kunlar kalendari, narx kalkulyatori, host, sharhlar), hero qidiruvi, FAQ / shartlar / maxfiylik, metadata
  - ⏳ "Eng ko'p bron qilingan" saralash (backend'da yo'q), "Biz haqimizda" va aloqa (egasidan ma'lumot kerak), shartlarning yuridik tahriri; sitemap — ✅ F9a
- [x] **F3. Bron va to'lov** (TZ 9–10) — bron vidjeti (narx serverda: `/quote`, `expected_total` → PRICE_CHANGED), mening bronlarim (ijarachi / host), bron sahifasi (holat tarixi, narx, aloqa faqat to'lovdan keyin), Payme'ga o'tish (faqat paycom.uz manziliga), bekor qilish, host tasdiqlash/rad etish
  - ✅ To'lovdan keyin bekor qilish va pul qaytarish (2026-12-25, LAUNCH P0-1)
- [x] **F4. Host paneli** (TZ 3.3, 8) — `/host`: mehmon/oddiy foydalanuvchi uchun tanishtiruv va "host bo'lish", host uchun panel (e'lonlar, holat bo'yicha amallar: pauza, qayta yoqish, o'chirish, moderatsiyaga yuborish; kutilayotgan bron so'rovlari soni); 7 qadamli e'lon yaratish/tahrirlash (konsol → komplekt → narx → joylashuv → rasmlar → kalendar → e'lon qilish), rasmlar (yuklash, tartib, asosiy rasm, o'chirish), kalendar bloklari
  - Qadamlar tartibi TZ'dan farq qiladi: backend e'lonni narx va shahar bilan yaratadi, rasm esa mavjud e'longa yuklanadi — shuning uchun rasmlar 5-qadamda
  - ⏳ Daromad/to'lovlar (TZ 10.4 — backend'da hali yo'q), host sharhlari va xabarlar (F6, F7)
- [x] **F5. Topshirish/qaytarish** (TZ 11–12) — bron sahifasida: host topshirish dalolatnomasi (2–8 rasm, komplekt e'londan oldindan to'ldiriladi, holat, "depozitni oldim"), renter "Konsolni oldim", renter qaytarish dalolatnomasi (komplekt topshirishdagidan), host "Qabul qildim" ("depozitni qaytardim"); dalolatnomalar rasmlari va komplekt farqlari (topshirish ↔ e'lon, qaytarish ↔ topshirish); depozit holati; nizo ochish (holat va tomonga qarab ruxsat etilgan turlar, host summa talab qila oladi), dalillar (izoh + rasm), admin qarori
  - Dalolatnoma va dalil rasmlari imzolangan `/api/v1/files/...` havolalari orqali (dev'da Next rewrite, backend `FILES_BASE_URL=/api/v1/files`)
  - ✅ Admin tomonidan nizoni ko'rib chiqish — F8c
- [x] **F6. Chat va bildirishnomalar** (TZ 13, 15) — `/messages` (suhbatlar ro'yxati + suhbat, telefonda bittadan), bron sahifasida "Chatga yozish"; xabar, rasm (izoh bilan), o'qildi belgilari (✓/✓✓), kun ajratgichlari, eski xabarlarni yuklash, to'lovgacha kontaktlar yashirilgani haqida izoh, shikoyat; yopilgan bron — faqat o'qish. Header: xabarlar va qo'ng'iroqcha (o'qilmaganlar soni, oxirgi bildirishnomalar), `/notifications` sahifasi; rus tilida bildirishnomalar `type` bo'yicha tarjima qilinadi
  - Real vaqt: bitta WebSocket butun sayt uchun (`/api/v1/ws`), kirish 60 soniyalik chipta bilan (`POST /auth/ws-ticket` — access token JavaScript'ga berilmaydi); hodisalar to'g'ridan-to'g'ri TanStack Query keshiga yoziladi; uzilsa qayta ulanadi (1→30 s) va o'tkazib yuborilganlarni REST'dan oladi, suhbat oynasi esa uzilish paytida 15 s da bir so'raydi
- [x] **F7. Sharhlar** (TZ 14) — bron sahifasida (faqat yakunlangan bron): yulduzcha baho (1–5) va ixtiyoriy izoh, ikki tomonlama yopiqlik izohi va muddat, "Sizning sharhingiz" / boshqa tomonning sharhi (ochilgach); boshqa tomon reytingi (host ijarachining, ijarachi egasining reytingini ko'radi, sharhlar ro'yxati bilan); e'lon sahifasida o'rtacha reyting, sharhlar va "Yana ko'rsatish", host kartasida host reytingi (TZ 6.3)
  - ✅ Admin moderatsiyasi (yashirish/qaytarish) — F8b; ommaviy profil sahifasi TZ'da alohida talab qilinmagan
- [x] **Bosh sahifa reklamasi** (TZ 4.3/4.4 asosida, egasining talabi) — hero'da aylanuvchi PlayStation takliflari: PS5 / PS5 Pro / PS4 oilalari bo'yicha jonli "kuniga X so'mdan · N ta e'lon" (backend `GET /listings/models`, bitta GROUP BY so'rov), filtrlangan katalogga havola, oxirgi slayd — hostlar uchun. Qidiruv hero'da qoladi; 6 s, hover/fokus/pauza va "harakatni kamaytirish"da to'xtaydi, telefonda surish. Footer'da Sony savdo belgisi izohi
  - ⏳ Tavsiya etilgan e'lonlar (TZ 4.4, `GET /listings/featured`) va admin boshqaradigan banner (TZ 16.6 CMS) — backend'da hali yo'q (F8'dan keyin alohida bosqich); har model uchun logotipsiz litsenziyali suratlar (egasi ko'rib tasdiqlaydi)
- [x] **F8. Admin paneli** (TZ 16)
  - [x] F8a — admin qobig'i (`/admin`, rol himoyasi: admin bo'lmaganga 404, menyu), dashboard (TZ 16.1, davr filtri), foydalanuvchilar (TZ 16.2: qidiruv, holat/rol filtri, profil, muddatli bloklash/blokdan chiqarish, super admin uchun ADMIN rolini berish/olish va audit tarixi)
  - [x] F8b — e'lonlar (TZ 16.3: moderatsiya navbati eng eskisi birinchi, holat va egasi bo'yicha filtr, to'liq ko'rish rasmlar va olib ketish manzili bilan, tasdiqlash / sabab bilan rad etish / yashirish / qayta ochish), sharhlar (yashirish sabab bilan / qayta ko'rsatish, reyting backend'da qayta hisoblanadi), chat shikoyatlari (TZ 13: ko'rilmaganlar navbati, faqat shikoyat qilingan xabar, butun chatni o'qish faqat sabab bilan — audit `chat.admin_read`, izoh bilan yopish); foydalanuvchi profilida shikoyatlar tarixi (backend `GET /admin/message-reports?sender_id=`) va e'lonlariga havola; dashboard kartalari tegishli ro'yxatlarga olib boradi
  - [x] F8c — bronlar (TZ 16.4: holat, yaratilgan sana, foydalanuvchi va e'lon bo'yicha filtr; to'liq hisob, sanalar, holatlar tarixi, to'lovlar, nizo havolasi; REFUND_PENDING'da "Qaytarildi deb belgilash" qaytarish raqami bilan), to'lovlar (holat/tizim/bron filtri; Payme `provider_state` va har bir so'rov/javob jurnali), nizolar (TZ 16.5: sukut bo'yicha hal qilinmaganlar — backend `?status=OPEN&status=UNDER_REVIEW`, eng eskisi birinchi; tavsif, ikki tomon dalillari, dalolatnomalar e'lon komplekti bilan solishtirib, tarix; "Ko'rib chiqishga olish" → qaror: kim haq, bron natijasi COMPLETED/REFUND_PENDING, depozit nizoda bo'lsa RETURN yoki CLAIM summasi ≤ depozit); profil va e'londan bronlarga havola
  - ⏳ TZ'da bor, backend'da yo'q: CMS (TZ 16.6), e'lonlarga shikoyat (TZ 16.3), komissiya sozlamalari bazada
  - Manfaatlar to'qnashuvi: admin o'zi ishtirok etgan e'lon, bron, nizo, sharh yoki shikoyat bo'yicha qaror chiqarmaydi (backend `forbid_own_case` → 403 CONFLICT_OF_INTEREST, super admin ham); panelda tugmalar o'rniga izoh
- [x] **F9. Sifat** — Playwright e2e, CSP (nonce), accessibility, sitemap/robots, nginx'ga frontend servisi (`X-Forwarded-For $remote_addr` + `TRUST_PROXY_HEADERS=true`)
  - [x] F9d — Playwright e2e (`frontend/e2e/`, tizimdagi Chrome, brauzer yuklanmaydi): ochiq yo'l (bosh sahifa → qidiruv → katalog → e'lon, til almashtirish, 404, kirishga yo'naltirish, klaviatura) desktop + telefon; bron oqimi ikki foydalanuvchi bilan (so'rov → chatda kontakt yashirin, host WebSocket orqali ko'radi → host tasdiqlaydi → ijarachi bekor qiladi, kunlar bo'shaydi; yiqilsa ham bron `afterEach`da bekor qilinadi); 27 sahifada axe + CSP + JS xatosi; oddiy foydalanuvchiga admin 404. Dev va production build'da o'tadi. Testlar topgan xatolar tuzatildi: bosh sahifadan ichki o'tishda header oq fonda oq matn bilan qolardi (yashirin hero), rus tilida bo'limlar bir xil id oldi, checkbox'larning nomi yo'q edi, production'da 404 sarlavhasi, Zod'ning `new Function` sinovi CSP buzilishi berardi (`jitless`)
  - [x] F9c — accessibility (WCAG 2.2 AA): axe-core bilan barcha sahifalar (mehmon, ijarachi/host, admin) tekshirildi va tuzatildi — "Asosiy mazmunga o'tish" havolasi, bron sahifasida h1, katalogda sarlavhalar tartibi, kontrast (bildirishnoma nishoni, qizil tugmalar, kalendar, chat), matn ichidagi havolalar tagiga chiziq, tugma nomlarida ko'rinadigan matn (til, hisob, xabarlar/bildirishnomalar soni), karusel nuqtalari ≥24 px, chat `role="log"`, dalil rasmlari havolalari nomi, 404 sarlavhasi
  - [x] F9b — frontend Docker obrazi (`frontend/Dockerfile`, Next standalone, root emas) va `docker-compose.prod.yml`'da `web` servisi; nginx: `/api/v1/` va WebSocket → backend, qolgan hammasi (sahifalar, BFF `/api/auth/*`, `/api/backend/*`) → Next.js, `X-Forwarded-For $remote_addr` + `TRUST_PROXY_HEADERS=true`, streaming uchun `proxy_buffering off`, HSTS (Docker'siz mashinada build qilib sinalmagan — staging'da)
  - [x] F9a — `sitemap.xml` (ochiq sahifalar + barcha faol e'lonlar, ikki tilda, hreflang bilan; soatiga yangilanadi), `robots.txt` (shaxsiy bo'limlar va `/api/` yopiq), har ochiq sahifada canonical + uz/ru/x-default hreflang, `SITE_URL`; CSP: har so'rovga yangi nonce (`src/proxy.ts`), skriptlar faqat o'z domenidan / nonce bilan / statik qobiqdagi React skripti hash bilan (`'strict-dynamic'` emas — PPR qobig'i build paytida yaratiladi, unga nonce tushmaydi)

## Production'ga chiqish

Barcha bosqichlar (backend 0–15, frontend F0–F9) bajarildi, lekin haqiqiy foydalanuvchilar va pul uchun hali majburiy
ishlar bor: to'lovdan keyin bekor qilish, hostga to'lovlar, OTP IP limiti, staging, Payme, backup/monitoring,
huquqiy talablar (Telegram bildirishnomalari tayyor). To'liq ro'yxat, ustuvorlik va tartib — **`docs/LAUNCH.md`**.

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

cd ../frontend                     # boshqa terminalda
npm install                        # faqat birinchi marta (maktab kompyuterida: node.npm)
cp .env.example .env.local         # faqat birinchi marta
npm run dev                        # http://localhost:3000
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
