# RentPlay — production'ga chiqish yo'l xaritasi

Holat: 2026-12-23 · `develop` (`main` hali 3-bosqichda — auth, `develop` 93 commit oldinda).
Bosqichlar ro'yxati va bajarilgan ishlar: `docs/ROADMAP.md`. Deploy qo'llanmasi: `docs/DEPLOY.md`.

## Qisqa javob

**Kod MVP sifatida tayyor va yaxshi sinalgan** — TZ 27'dagi MVP funksiyalarining hammasi bor: ro'yxatdan o'tish,
e'lonlar, katalog, bron, Payme, topshirish/qaytarish, depozit qaydlari, chat, sharhlar, nizolar, sayt ichidagi
bildirishnomalar, admin panel. Testlar: backend 412, frontend unit 137, e2e 42 (dev va production build'da).

**Lekin haqiqiy foydalanuvchilar va haqiqiy pul uchun hali TAYYOR EMAS.** To'siqlar to'rt guruhda:

| Guruh | Asosiy muammo |
|---|---|
| Pul oqimi | To'lovdan keyin bekor qilish — ✅ tayyor (P0-1); hostlarga to'lovni kuzatish — ✅ tayyor (P0-2) |
| Infratuzilma | Docker obrazlari hech qachon build qilinmagan, staging yo'q, Payme va Eskiz haqiqiy muhitda sinalmagan |
| Xavfsizlik | OTP limiti (IP va kunlik SMS chegarasi) — ✅ tayyor; qolgani: staging'da haqiqiy IP to'g'ri kelishini tekshirish, Q-2 |
| Huquqiy (TZ 29) | Yuridik shakl, oferta, shaxsiy ma'lumotlar talablari, Payme shartnomasi va fiskal chek |

**Tavsiya:** `develop → main` relizini quyidagi P0 ishlar (0–4-bosqichlar) tugaguncha qoldirish. `main` = production,
unga birlashtirish deploy degani. Taxminiy muddat: 4–5 hafta, uning katta qismi tashqi jarayonlar (yurist, Payme,
Eskiz) — ularni birinchi kunning o'zida boshlash kerak.

Hajm belgilari: **S** ≤ 1 kun · **M** 2–3 kun · **L** ~1 hafta (kod + testlar + tushuntirish).

---

## 0. Egasining qarorlari (kod yozishdan oldin)

Bular biznes qarorlari — Claude ularni o'zi tanlamaydi, lekin variantlar bilan yordam beradi.

| # | Savol | Nimaga ta'sir qiladi |
|---|---|---|
| D1 | Yuridik shakl: MChJ yoki YaTT? Platforma "sotuvchi"mi (to'liq summa) yoki "agent"mi (faqat komissiya)? | Payme shartnomasi, soliq, fiskal chek, payout |
| D2 | ✅ **Qaror (2026-12-25):** ijarachi 2+ kun oldin bekor qilsa — 100%, 1 kun oldin — 50%, boshlanish kunida — 0%; host bekor qilsa yoki boshlanish kuni oxirigacha topshirmasa — 100%; "ijarachi kelmadi" — admin hal qiladi. Qaytmagan qism host'ga (10% komissiya bilan). Yurist ko'rib chiqishi kerak (H-2) | P0-1 |
| D3 | ✅ **Qaror (2026-12-25):** yakunlangandan 2 kun keyin (`PAYOUT_HOLD_DAYS`), host kartasiga, minimal summasiz | P0-2 |
| D4 | Ishga tushirish shahri (Toshkent tumanlari bazada bor; boshqa shaharlar — `locations/data.py`) | Kontent, marketing |
| D5 | Qo'llab-quvvatlash: telefon, Telegram, ish vaqti | P0-6, footer |
| D6 | Server va domen: O'zbekistondagi hosting (pastda, 4-bosqich), `rentplay.uz` | 2-bosqich |
| D7 | ✅ **Qaror (2026-12-23): Telegram bot** (@rentplaygo_bot) — tasdiqlash kodlari ham, bron xabarnomalari ham. SMS (Eskiz) ixtiyoriy zaxira | P0-4 |

## 1. Kod: majburiy ishlar (P0)

| # | Ish | Nega to'siq | Hajm |
|---|---|---|---|
| P0-1 | ✅ **Bajarildi (2026-12-25): to'lovdan keyin bekor qilish (TZ 9.5).** Siyosat nusxasi bronda (`CANCELLATION_POLICY` sozlamasi); ijarachi / host bekor qiladi; topshirilmasa avtomatik → `REFUND_PENDING` → admin pulni Payme kabinetida (faqat to'liq summa) yoki o'tkazma bilan qaytaradi va belgilaydi; "ijarachi kelmadi" nizosi; nizoda qisman qaytarish. Qolgani: Payme'da haqiqiy qaytarishni sandbox'da sinash (I-4) | Hozir `PAID` bron faqat host topshirsa yoki Payme tranzaksiyani bekor qilsa o'zgaradi. Host kelmasa, pul platformada osilib qoladi, ijarachi hech narsa qila olmaydi: `PAID`da nizo ochilmaydi | L |
| P0-2 | ✅ **Bajarildi (2026-12-25): hostga to'lovlar (TZ 10.4), qo'lda.** `/admin/payouts` va `/host/earnings`. Ledger'dagi `HOST_PAYABLE` bo'yicha "kimga qancha qarzmiz"; admin to'lov yozuvi (summa, o'tkazma raqami, sana) ledger'ga yoziladi va audit qilinadi; host panelida "Daromad" bo'limi | Platforma hostlar pulini qabul qiladi, lekin uni kimga, qachon o'tkazganini kuzatadigan joy yo'q — buxgalteriya va nizolar uchun xavfli | L |
| P0-3 | ✅ **Bajarildi (2026-12-25): OTP so'rovlariga IP limiti.** Bitta IP'dan soatiga 30 ta (`OTP_REQUESTS_PER_IP`, IPv6 — /64 bo'yicha), 404/409 javoblar ham sanaladi; Eskiz uchun kunlik chegara (`SMS_DAILY_LIMIT`, 500): 80% da va tugaganda adminlarga bildirishnoma, tugagach kod bot orqali. Staging'da: ikki xil tarmoqdan sinab, limit alohida sanalishini tekshirish | Telegram'da bot faqat raqamini o'zi ulagan odamga yozadi, ulanmagan raqamga hech narsa ketmaydi — pul sarflanmaydi. Lekin limit faqat raqam bo'yicha (soatiga 5 ta), Eskiz yoqilsa minglab raqamga SMS yuborib pulni quritish mumkin | S |
| P0-4 | ✅ **Bajarildi (2026-12-23): Telegram bot.** `telegram` servisi (`python -m app.cli telegram-bot`): raqamni «Raqamni yuborish» tugmasi bilan ulash, tasdiqlash kodlari, `notifications` outbox'idagi barcha xabarnomalar botga (bir marta, bloklasa — uziladi). Qolgani: production'dan oldin tokenni BotFather'da `/revoke` qilib yangilash | Host 24 soat ichida javob berishi kerak. Saytga kirmasa so'rovdan bexabar qoladi → bronlar muddati o'tadi | M |
| P0-5 | **Payme fiskal ma'lumotlari** — `CheckPerformTransaction` javobida `detail` (MXIK kodi, birlik, QQS) | Soliq talablari uchun kerak bo'lishi mumkin; Payme bilan shartnomada aniqlanadi. Kodlar D1'dan keyin ma'lum bo'ladi | S |
| P0-6 | **Kontakt va "Biz haqimizda" sahifalari**, footer'da operator ma'lumotlari (nomi, STIR, manzil, telefon) | Iste'molchilar huquqi; Payme ham saytda oferta, narxlar, qaytarish tartibi va kontaktlar bo'lishini talab qiladi | S |
| P0-7 | **Hisobni o'chirish so'rovi** (shaxsiy ma'lumotlar subyektining huquqi). Faol bron yoki qarzdorlik bo'lsa — rad etiladi | Shaxsiy ma'lumotlar qonuni; maxfiylik siyosatida va'da qilinadi | M |

## 2. Infratuzilma va staging

| # | Ish | Izoh |
|---|---|---|
| I-1 | Server va domen (D6), DNS | Kamida 2 vCPU / 4 GB RAM / 60 GB disk (Postgres, Redis, api×2, web, nginx) |
| I-2 | **Docker obrazlarini build qilish va staging'da ishga tushirish** | Shu paytgacha hech qachon build qilinmagan (dev kompyuterda Docker yo'q). Staging = alohida subdomen, sandbox to'lov, test foydalanuvchilar (TZ 24) |
| I-3 | **Telegram bot** production tokeni (BotFather `/revoke` → yangi token, `.env.production`), staging uchun alohida bot. **Eskiz** — ixtiyoriy: Telegram'siz foydalanuvchilar uchun kerak bo'lsa | Production sozlamasi Telegram bot yoki Eskiz'siz ishga tushmaydi. Eskiz shablonini tasdiqlatish bir necha kun oladi |
| I-4 | **Payme:** merchant kabineti, sandbox'da to'liq sinov (Payme o'z test ssenariylarini o'tkazadi), keyin production kaliti | Hozirgacha Payme so'rovlari faqat lokal simulyatsiya qilingan |
| I-5 | TLS (certbot) + yangilash cron'i | `DEPLOY.md` 3-bo'lim |
| I-6 | **Backup:** kunlik `pg_dump` + media, **boshqa joyga** nusxa, qayta tiklashni sinash | `DEPLOY.md` 7-bo'lim; tiklash sinalmagan backup — backup emas |
| I-7 | Monitoring: uptime tekshiruvi, xatolar (Sentry yoki shunga o'xshash), disk/RAM ogohlantirishlari | TZ 22: 99.5% uptime, xatolar haqida alert |
| I-8 | **CI (GitHub Actions):** har push'da backend `pytest` + frontend typecheck / lint / test / build; e2e — staging'ga qarshi | TZ 24 CI/CD |
| I-9 | Firewall (faqat 22/80/443), SSH kalit bilan, Postgres va Redis tashqariga yopiq, kuchli `JWT_SECRET` va parollar | `DEPLOY.md` |

## 3. QA (staging'da)

| # | Ish |
|---|---|
| Q-1 | TZ 23.3 to'liq ssenariysini e2e'ga qo'shish: ro'yxatdan o'tish → e'lon → admin tasdig'i → qidiruv → bron → Payme sandbox to'lovi → topshirish → qaytarish → sharh |
| Q-2 | Xavfsizlik: `pip-audit`, `npm audit`, TZ 23.4 ro'yxati (IDOR, rate limit, callback soxtalash, race condition) bo'yicha tekshiruv, `/security-review` |
| Q-3 | Tezlik: telefonda Lighthouse, API javoblari 500 ms ichida (TZ 22) |
| Q-4 | Haqiqiy telefonlarda (Android + iPhone, Safari) qo'lda sinov |
| Q-5 | Yopiq beta: 5–10 ta tanish host va ijarachi, 1–2 hafta, kichik summalar bilan |

## 4. Huquqiy (parallel — egasi + yurist, TZ 29)

| # | Ish | Izoh |
|---|---|---|
| H-1 | Yuridik shakl va soliq rejimi (D1) | Payme shartnomasi va fiskal chek shunga bog'liq |
| H-2 | Ommaviy oferta (foydalanuvchi shartnomasi) va host shartnomasi | Saytdagi "Shartlar" va "Maxfiylik" matnlari biznes qoidalarga mos, lekin yurist tahriridan o'tmagan |
| H-3 | Shaxsiy ma'lumotlar | 2021-yildan O'zbekiston fuqarolarining ma'lumotlari O'zbekistondagi serverlarda saqlanishi shart edi; 2026-yil martida (Qonun № 1125) bu talab faqat ayrim toifalarga toraytirildi, ro'yxatni Vazirlar Mahkamasi tasdiqlaydi. Yurist bilan aniqlang; eng xavfsiz yo'l — server O'zbekistonda. Ma'lumotlar bazasini davlat reestriga kiritish kerakmi — ham aniqlang |
| H-4 | Payme merchant shartnomasi, fiskal chek (OFD) | Kim sotuvchi va chekda nima yoziladi (D1) |
| H-5 | Depozit va zararni qoplash tartibi, javobgarlik chegaralari, iste'molchilar huquqlari | Depozit hozir "faqat qayd" (platforma pulni ushlamaydi) — shartnomada aniq yozilishi kerak |
| H-6 | PlayStation savdo belgisi | Logotip ishlatilmaydi, footer'da izoh bor — yurist tasdiqlasin |

## 5. Reliz

1. P0, infratuzilma, QA va huquqiy ishlar tugagach — **egasining roziligi bilan** `develop → main`, `v1.0.0` tegi.
2. Production deploy (`DEPLOY.md`): migratsiyalar, `seed-locations`, `create-superadmin`.
3. Smoke test: kichik summa bilan haqiqiy to'lov va uni qaytarish.
4. Birinchi hafta: loglarni kuzatish, backup va tiklashni tekshirish.

## Tavsiya etilgan tartib

| Hafta | Ishlar |
|---|---|
| 1 | Qarorlar D1–D7; yurist bilan uchrashuv; server va domen; **Payme va Eskiz arizalari** (ular eng ko'p kutiladi); P0-3 |
| 1–3 | P0-1, P0-2, P0-4, P0-6, P0-7 (har biri: kod → test → tushuntirish → `develop`) |
| 2–3 | Staging, Docker build, CI, backup, monitoring (I-1…I-9) |
| 3–4 | Payme sandbox, P0-5, Q-1…Q-4 |
| 4–5 | Yopiq beta (Q-5), tuzatishlar, reliz |

---

## Relizdan keyin

**P1 — birinchi oy:**
- Erta qaytarilganda qolgan kunlarni bo'shatish.
- Telefon raqamini almashtirish (backend'da yo'q).
- Ildiz darajasidagi xato sahifasi (`global-error.tsx`).
- Open Graph rasmi va structured data (TZ 22 SEO).
- Analytics (TZ 26 KPI) — cookie roziligi bilan.
- E'longa shikoyat qilish (TZ 16.3).
- Komissiyani bazadan sozlash.
- SMS kanali (Eskiz) — Telegram'i yo'q foydalanuvchilar uchun, agar kerak bo'lsa (kod tayyor: `SMS_PROVIDER=eskiz`).

**P2 — v2 (TZ 27):**
- To'lov va saqlash: Click; S3.
- Admin va kontent: CMS (banner, FAQ, tavsiya etilgan e'lonlar — TZ 16.6); "eng ko'p bron qilingan" saralash.
- Pul oqimi: avtomatik payout; murakkab depozit.
- O'sish va xavfsizlik: anti-fraud (TZ 21.5); promo-kod va referral.
- Toshkentdan boshqa shaharlar.
