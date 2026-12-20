# RENTPLAY
## TEXNIK TOPSHIRIQ (ТЕХНИЧЕСКОЕ ЗАДАНИЕ)

**Hujjat:** Technical Specification (TZ / ТЗ)  
**Loyiha:** RentPlay  
**Versiya:** 1.0  
**Sana:** 20.12.2026  
**Platforma:** Web Application (Responsive)  
**Bozor:** O‘zbekiston Respublikasi  
**Biznes modeli:** P2P Marketplace  
**Mahsulot:** PlayStation 4 / PlayStation 5 ijarasi  
**Hujjat holati:** Dastlabki ishlab chiqish spetsifikatsiyasi

---

# 1. LOYIHA HAQIDA UMUMIY MA'LUMOT

## 1.1. Loyiha nomi

RentPlay — PlayStation konsollarini ijaraga beruvchi va ijaraga oluvchi foydalanuvchilarni yagona platformada birlashtiruvchi onlayn marketplace.

## 1.2. Loyihaning maqsadi

O‘zbekiston hududida PlayStation konsollarini ijaraga berish va olish jarayonini raqamlashtirish, soddalashtirish va xavfsiz tashkil qilish.

Platforma orqali:
- PlayStation egalari o‘z konsollarini ijaraga joylashtiradi.
- Ijarachilar o‘z hududidagi mavjud konsollarni qidiradi.
- Foydalanuvchilar narx va shartlarni solishtiradi.
- Ijara sanasi va topshirish usulini tanlaydi.
- Bron va to‘lov platforma orqali amalga oshiriladi.
- Ijara jarayoni kuzatiladi.
- Yakunda foydalanuvchilar bir-birini baholaydi.

## 1.3. Loyihaning asosiy biznes modeli

P2P — Peer-to-Peer Marketplace.

Platforma PlayStation konsollarini o‘zi sotib olmaydi. Qurilmalar jismoniy shaxslarga yoki professional ijarachilarga tegishli bo‘ladi.

RentPlay vositachi platforma sifatida:
- Mijozlarni topadi.
- Buyurtmalarni boshqaradi.
- To‘lovlarni tashkil qiladi.
- Komissiya oladi.
- Ishonch va xavfsizlik mexanizmlarini taqdim etadi.

## 1.4. Maqsadli auditoriya

| Auditoriya | Ehtiyoj |
|---|---|
| Talabalar | Arzon narxda PS ijarasi |
| Yoshlar | Vaqtinchalik gaming |
| Oilalar | Bolalar uchun PS |
| PS egalari | Qo‘shimcha daromad |
| Gaming klublar | Qo‘shimcha mijozlar |
| Professional Host'lar | Ijara biznesini kengaytirish |

## 1.5. Platforma tillari

Birinchi versiyada:
- O‘zbek tili — asosiy.
- Rus tili — qo‘shimcha.

Kelajakda ingliz tilini qo‘shish imkoniyati saqlanadi.

Valyuta: UZS (so‘m).

---

# 2. FOYDALANUVCHI ROLLARI VA HUQUQLARI

Platformada 4 ta asosiy rol mavjud.

## 2.1. Guest — Ro‘yxatdan o‘tmagan foydalanuvchi

Imkoniyatlari:
- Bosh sahifani ko‘rish.
- Katalogni ko‘rish.
- E'lonlarni qidirish.
- Filtrlash va saralash.
- Konsol haqida ma'lumot ko‘rish.
- Narx va ijara shartlarini ko‘rish.
- Ro‘yxatdan o‘tish.

Cheklovlar:
- Bron yaratolmaydi.
- Xabar yuborolmaydi.
- Sharh yozolmaydi.
- E'lon joylashtira olmaydi.

## 2.2. Renter — Ijarachi

Imkoniyatlari:
- Profil yaratish.
- Telefon raqamini tasdiqlash.
- Shaxsni tasdiqlash (talab etilgan holatlarda).
- Konsollarni qidirish.
- Sevimlilarga qo‘shish.
- Bron yaratish.
- Online to‘lov.
- Buyurtmalarni kuzatish.
- Host bilan yozishish.
- Ijarani bekor qilish (belgilangan siyosat asosida).
- Sharh va reyting qoldirish.
- Nizo ochish.

## 2.3. Host — Ijaraga beruvchi

Imkoniyatlari:
- Profil yaratish.
- Shaxsni tasdiqlash.
- PlayStation e'loni joylashtirish.
- Rasmlar yuklash.
- Narx belgilash.
- Depozit talabini ko‘rsatish.
- Mavjud sanalarni boshqarish.
- Buyurtmalarni tasdiqlash yoki rad etish.
- Daromadlarni kuzatish.
- Bron tarixini ko‘rish.
- Ijarachiga xabar yuborish.
- Konsol topshirilganini va qaytarilganini tasdiqlash.
- Nizolar bo‘yicha dalillar taqdim etish.

Muhim: bir foydalanuvchi bir vaqtning o‘zida Renter va Host bo‘lishi mumkin. Alohida akkaunt ochish talab qilinmaydi.

## 2.4. Admin — Administrator

Imkoniyatlari:
- Foydalanuvchilarni boshqarish.
- Host'larni tekshirish.
- E'lonlarni moderatsiya qilish.
- Bronlarni ko‘rish.
- To‘lovlarni kuzatish.
- Refund va payout jarayonlarini nazorat qilish.
- Nizolarni hal qilish.
- Sharhlarni moderatsiya qilish.
- Shikoyatlarni ko‘rib chiqish.
- Platforma statistikasi.
- Komissiyalarni sozlash.
- Banner va kontentlarni boshqarish.

## 2.5. Super Admin

Adminlardan yuqori vakolatga ega.

- Admin yaratish va o‘chirish.
- Rollar va ruxsatlarni boshqarish.
- Global sozlamalar.
- Komissiya konfiguratsiyasi.
- Audit log'larni ko‘rish.
- Muhim operatsiyalarni tasdiqlash.

---

# 3. SAYTNING TO‘LIQ SAHIFALAR XARITASI

## 3.1. Public Website

```text
/
├── Home
├── Catalog
│   ├── PS4
│   ├── PS4 Slim
│   ├── PS4 Pro
│   ├── PS5
│   ├── PS5 Slim
│   └── PS5 Pro
│
├── Listing Details
│   └── /listing/[slug]
│
├── How It Works
├── Become a Host
├── About Us
├── FAQ
├── Contact
├── Blog (keyingi bosqich)
│
├── Login
├── Register
├── Forgot Password
│
├── Terms of Service
├── Privacy Policy
├── Rental Agreement
└── Cancellation Policy
```

## 3.2. User Dashboard

```text
/account
├── Dashboard
├── Profile
├── Verification
├── My Bookings
│   └── Booking Details
├── Favorites
├── Messages
├── Reviews
├── Notifications
└── Settings
```

## 3.3. Host Dashboard

```text
/host
├── Overview
├── My Listings
│   ├── All Listings
│   ├── Create Listing
│   ├── Edit Listing
│   └── Listing Details
│
├── Calendar
├── Booking Requests
├── Active Rentals
├── Completed Rentals
├── Earnings
├── Payouts
├── Messages
├── Reviews
└── Settings
```

## 3.4. Admin Panel

```text
/admin
├── Dashboard
├── Users
├── Hosts
├── Verification
├── Listings
├── Categories
├── Bookings
├── Payments
├── Refunds
├── Payouts
├── Commissions
├── Disputes
├── Reviews
├── Reports
├── Locations
├── Notifications
├── CMS
├── Admin Management
├── Audit Logs
└── System Settings
```

---

# 4. HOMEPAGE — BOSH SAHIFA

## 4.1. Header

Header barcha public sahifalarda mavjud bo‘ladi.

Elementlar:
- RentPlay logotipi.
- Bosh sahifa.
- Katalog.
- Qanday ishlaydi?
- Ijaraga berish.
- Til tanlash.
- Sevimlilar.
- Kirish / Ro‘yxatdan o‘tish.
- Profil menyusi.

Header responsive bo‘lishi kerak.

Mobil versiyada:
- Logo.
- Qidiruv.
- Profil.
- Hamburger menu.

## 4.2. Hero Section

Asosiy sarlavha:

"PlayStation ijaraga ol. O‘ynashni boshlа!"

Subtitle:

"Kerakli PlayStation'ni o‘z shahringdan top va qulay muddatga ijaraga ol."

Elementlar:
- Shahar tanlash.
- Konsol modeli.
- Ijara sanasi.
- Qidiruv tugmasi.

CTA:
- PlayStation topish.
- Ijaraga berishni boshlash.

## 4.3. Popular Categories

Kategoriya kartalari:
- PlayStation 4.
- PlayStation 4 Slim.
- PlayStation 4 Pro.
- PlayStation 5.
- PlayStation 5 Slim.
- PlayStation 5 Pro.

Har bir kategoriya bosilganda tegishli katalog ochiladi.

## 4.4. Featured Listings

Platformada tavsiya etilgan e'lonlar ko‘rsatiladi.

Listing card tarkibi:
- Asosiy rasm.
- Konsol modeli.
- Shahar/tuman.
- Kunlik narx.
- Reyting.
- Sharhlar soni.
- Delivery mavjudligi.
- Sevimlilarga qo‘shish tugmasi.

## 4.5. How It Works

3 bosqich:

1. Konsolni toping.
2. Bron qiling va to‘lang.
3. PS'ni oling va o‘ynang.

## 4.6. Become a Host

Sarlavha:

"PlayStation'ingiz sizga daromad keltirsin!"

CTA:
"Ijaraga berishni boshlash"

## 4.7. Trust Section

- Tasdiqlangan foydalanuvchilar.
- Shaffof narxlar.
- Bron tarixi.
- Xavfsiz to‘lov.
- Qo‘llab-quvvatlash.

Faqat amalda mavjud bo‘lgan himoya imkoniyatlari ko‘rsatilishi kerak.

## 4.8. Footer

- Kompaniya haqida.
- Aloqa.
- FAQ.
- Foydalanish shartlari.
- Maxfiylik siyosati.
- Telegram va Instagram.
- Copyright.

---

# 5. CATALOG — KATALOG SAHIFASI

URL: `/catalog`

## 5.1. Qidiruv va filtrlar

Filtrlar:

1. Shahar.
2. Tuman.
3. Konsol modeli.
4. Minimal narx.
5. Maksimal narx.
6. Boshlanish sanasi.
7. Tugash sanasi.
8. Yetkazib berish mavjudligi.
9. Pickup mavjudligi.
10. Reyting.
11. Depozit miqdori.

## 5.2. Saralash

- Arzonidan qimmatiga.
- Qimmatidan arzoniga.
- Eng yuqori reyting.
- Eng ko‘p bron qilingan.
- Yangi e'lonlar.

## 5.3. Natijalar

Grid formatida e'lonlar ko‘rsatiladi.

Desktop: 3–4 ustun.

Tablet: 2 ustun.

Mobile: 1–2 ustun.

## 5.4. Empty State

Natija topilmasa:

"Tanlangan hududda hozircha mavjud konsollar topilmadi."

Tavsiya:
- Filtrlarni tozalash.
- Sanani o‘zgartirish.
- Boshqa hududni tanlash.

---

# 6. LISTING DETAILS — E'LON SAHIFASI

URL: `/listing/[slug]`

Sahifaning tarkibi:

## 6.1. Gallery

- Asosiy rasm.
- Qo‘shimcha rasmlar.
- Fullscreen ko‘rish.
- Rasmlarni kattalashtirish.

## 6.2. Product Information

- Konsol nomi.
- Model.
- Holati.
- Tavsifi.
- Ishlab chiqarilgan yili (ixtiyoriy).
- Komplektatsiyasi.
- Joystick soni.
- O‘yinlar ro‘yxati.
- Reyting.
- Sharhlar.

## 6.3. Host Information

- Host ismi.
- Profil rasmi.
- Tasdiqlanganlik holati.
- Reyting.
- Ijaralar soni.
- Platformaga qo‘shilgan sana.
- Javob berish ko‘rsatkichi (yetarli ma'lumot yig‘ilgach).

## 6.4. Location

- Shahar.
- Tuman.
- Taxminiy hudud.
- Aniq manzil faqat tasdiqlangan bron va tegishli ruxsatdan keyin ko‘rsatiladi.

## 6.5. Pricing

- Kunlik ijara narxi.
- Depozit.
- Yetkazib berish narxi.
- Minimal ijara muddati.
- Qo‘shimcha xarajatlar.

## 6.6. Booking Widget

Maydonlar:
- Boshlanish sanasi.
- Tugash sanasi.
- Delivery yoki Pickup.
- Yetkazish manzili (Delivery bo‘lsa).
- Izoh.

Hisob-kitob:

```text
Rental price = Daily price × Rental days

Subtotal = Rental price

Delivery = Delivery fee

Deposit = Refundable deposit

Platform fee = Applicable fee (if any)

Total due = Subtotal + Delivery + Deposit + Platform fee
```

Narxlar va to‘lov shartlari foydalanuvchiga to‘lovdan oldin aniq ko‘rsatiladi.

---

# 7. AUTHENTICATION — RO‘YXATDAN O‘TISH

## 7.1. Register

Maydonlar:
- Ism.
- Familiya.
- Telefon raqami.
- Parol (agar password login tanlansa).
- Foydalanish shartlariga rozilik.

Telefon raqamiga OTP yuboriladi.

## 7.2. Login

Variantlar:
- Telefon + OTP.
- Telefon + parol.

## 7.3. Forgot Password

Telefon orqali parolni tiklash.

## 7.4. Security

- OTP muddati cheklangan.
- OTP qayta yuborish limiti.
- Login rate limiting.
- Session management.
- Parollar xavfsiz hash bilan saqlanadi.

---

# 8. HOST — E'LON JOYLASHTIRISH

URL: `/host/listings/new`

## 8.1. Step 1 — Console information

- Konsol modeli.
- Konsol holati.
- Qisqacha sarlavha.
- Tavsif.

## 8.2. Step 2 — Photos

- Asosiy rasm.
- Qo‘shimcha rasmlar.
- Maksimal 10 ta rasm (admin sozlamasiga bog‘liq).
- Rasm formati: JPG, PNG, WebP.
- Fayl hajmi cheklovi.

## 8.3. Step 3 — Accessories

- DualSense/DualShock joystick soni.
- HDMI kabel.
- Power kabel.
- Zaryadlash kabeli.
- O‘yinlar.
- Qo‘shimcha jihozlar.

## 8.4. Step 4 — Pricing

- Kunlik narx.
- Depozit.
- Minimal ijara muddati.
- Maksimal ijara muddati.
- Yetkazib berish narxi.

## 8.5. Step 5 — Location

- Viloyat.
- Shahar.
- Tuman.
- Pickup mavjudligi.
- Delivery mavjudligi.
- Pickup manzili.

## 8.6. Step 6 — Availability

Host kalendarda:
- Bo‘sh sanalarni belgilaydi.
- Band sanalarni yopadi.
- Ta'til davrini belgilaydi.

## 8.7. Step 7 — Publish

E'lon moderation jarayoniga yuboriladi.

Listing statuslari:

```text
DRAFT
PENDING_MODERATION
ACTIVE
REJECTED
PAUSED
ARCHIVED
```

---

# 9. BOOKING SYSTEM — BRON TIZIMI

Bu platformaning eng muhim modullaridan biri.

## 9.1. Booking yaratish

Renter:
1. E'lonni tanlaydi.
2. Sanani tanlaydi.
3. Topshirish usulini tanlaydi.
4. Narxni ko‘radi.
5. Bron so‘rovini yuboradi.

## 9.2. Host tasdig‘i

Host:
- Bronni tasdiqlaydi.
- Bronni rad etadi.

Host javob berishi uchun belgilangan muddat bo‘ladi.

Muddat tugasa, bron EXPIRED bo‘ladi.

## 9.3. Availability tekshiruvi

Backend har bir bron uchun:
- E'lon ACTIVE ekanligini.
- Konsol bo‘sh ekanligini.
- Sana to‘g‘riligini.
- Minimal va maksimal ijara muddatini.
- Narx o‘zgarmaganligini tekshiradi.

Bir konsol uchun bir-biriga to‘g‘ri keladigan faol bronlar yaratilmasligi shart.

## 9.4. Booking Status

```text
PENDING_HOST
HOST_APPROVED
AWAITING_PAYMENT
PAID
READY_FOR_HANDOVER
ACTIVE
RETURN_PENDING
COMPLETED

REJECTED
CANCELLED
EXPIRED
PAYMENT_FAILED
DISPUTED
REFUND_PENDING
REFUNDED
```

Statuslar faqat ruxsat etilgan server transition orqali o‘zgaradi.

## 9.5. Cancellation

Bekor qilish siyosati admin tomonidan konfiguratsiya qilinadi.

- To‘lovdan oldin bekor qilish.
- To‘lovdan keyin bekor qilish.
- Host bekor qilishi.
- Ijarachi bekor qilishi.
- Kechiktirilgan qaytarish.
- Nizo mavjud holat.

Refund summasi va shartlari buyurtma yaratilgan paytdagi siyosat nusxasiga asoslanadi.

---

# 10. PAYMENT SYSTEM — TO‘LOV TIZIMI

Birinchi integratsiyalar:
- Payme.
- Click (keyingi bosqich).

## 10.1. Payment flow

1. Host bronni tasdiqlaydi.
2. Backend yakuniy summani hisoblaydi.
3. Payment order yaratiladi.
4. Foydalanuvchi provayder checkout sahifasiga o'tadi.
5. To‘lov amalga oshiriladi.
6. Provayder backend'ga callback yuboradi.
7. Backend imzo va tranzaksiyani tekshiradi.
8. Payment SUCCESS bo‘ladi.
9. Booking PAID bo‘ladi.

## 10.2. Payment Status

```text
CREATED
PENDING
SUCCESS
FAILED
CANCELLED
REFUND_PENDING
REFUNDED
PARTIALLY_REFUNDED
```

## 10.3. Muhim talablar

- Callback signature tekshiriladi.
- Takroriy callback xavfsiz qayta ishlanadi.
- Idempotency qo‘llanadi.
- Frontend'dagi success URL ishonchli to‘lov dalili hisoblanmaydi.
- Har bir tranzaksiya uchun unique ID bo‘ladi.
- Refund operatsiyasi qayd qilinadi.
- Pul hisob-kitoblari audit qilinadi.

## 10.4. Host payout

Platforma komissiyani ajratadi va Host'ga tegishli mablag‘ni tasdiqlangan hisob-kitob mexanizmi asosida o'tkazadi.

Avtomatik split yoki escrow faqat to‘lov provayderi va huquqiy model tomonidan qo‘llab-quvvatlansa joriy qilinadi.

---

# 11. DELIVERY VA PICKUP

## 11.1. Delivery

Renter yetkazib berish variantini tanlaydi.

Maydonlar:
- Viloyat.
- Shahar.
- Tuman.
- Manzil.
- Telefon.
- Qo‘shimcha izoh.

Yetkazib berish:
- Host tomonidan.
- Kelishilgan kuryer tomonidan.

Delivery fee alohida hisoblanadi.

## 11.2. Pickup

Renter Host ko‘rsatgan manzildan konsolni oladi.

Aniq manzil bron tasdiqlangandan keyin ochiladi.

## 11.3. Handover

Topshirishda:
- Konsol rasmi.
- Joystick rasmi.
- Komplektatsiya.
- Tashqi holat.
- Topshirish vaqti.
- Ikki tomon tasdig‘i.

Ma'lumotlar Handover Record sifatida saqlanadi.

## 11.4. Return

Qaytarishda ham xuddi shunday jarayon bajariladi.

Agar zarar aniqlansa:
- Nizo ochiladi.
- Dalillar yuklanadi.
- Admin ko‘rib chiqadi.
- Qaror qayd qilinadi.

---

# 12. DEPOSIT — GAROV TIZIMI

Har bir Host o‘z e'lonida depozit talabini belgilashi mumkin.

Depozit:
- Qaytariladigan summa.
- Ijara narxidan alohida.
- To‘lovdan oldin ko‘rsatiladi.
- Qaytarish shartlari tushuntiriladi.

Depozit bo‘yicha tizim holatlari:

```text
NOT_REQUIRED
REQUIRED
PAID
HELD
RELEASE_PENDING
RELEASED
CLAIMED
DISPUTED
REFUNDED
```

Depozitni ushlab turish, qaytarish yoki zarar uchun ishlatish faqat tegishli shartnoma, huquqiy asos va to‘lov mexanizmi bilan amalga oshiriladi.

MVP'da bunday mexanizm mavjud bo'lmasa, depozit miqdori faqat ma'lumot sifatida ko'rsatiladi va alohida kelishuv jarayoni belgilanadi. Platforma himoyasi mavjud bo'lmagan holatda escrow bor deb e'lon qilinmaydi.

---

# 13. MESSAGING — ICHKI CHAT

Foydalanuvchilar bron bilan bog‘langan chat orqali yozishadi.

Funksiyalar:
- Xabar yuborish.
- Xabarlarni ko‘rish.
- O‘qilgan holati.
- Rasm yuborish (cheklangan).
- Booking bilan bog‘lash.
- Shikoyat qilish.

Xavfsizlik:
- Faqat tegishli foydalanuvchilar chatni ko‘radi.
- Spam cheklovi.
- Fayllar tekshiriladi.
- Admin kirishi audit qilinadi.

---

# 14. REVIEW VA RATING

Faqat yakunlangan bron uchun sharh yozish mumkin.

Reyting:
1 dan 5 gacha.

Sharhlar:
- Host haqida.
- Renter haqida.

Admin:
- Haqoratli kontentni yashirishi.
- Shikoyatni ko‘rib chiqishi.
- Sharhni moderation qilish.

Reyting faqat haqiqiy ijara tajribasiga bog‘lanadi.

---

# 15. NOTIFICATION SYSTEM

Bildirishnomalar:
- SMS.
- Telegram bot.
- Email.
- Sayt ichidagi notification.

Hodisa:
- Ro‘yxatdan o‘tish.
- OTP.
- Yangi bron.
- Bron tasdiqlandi.
- Bron rad etildi.
- To‘lov amalga oshdi.
- To‘lov xatosi.
- Ijara boshlanishi yaqin.
- Qaytarish muddati.
- Nizo ochilishi.
- Refund holati.
- Sharh qoldirish.

Notification yuborish asinxron queue orqali amalga oshirilishi tavsiya etiladi.

---

# 16. ADMIN PANEL

## 16.1. Dashboard

Statistika:
- Umumiy foydalanuvchilar.
- Faol Host'lar.
- Faol e'lonlar.
- Jami bronlar.
- Yakunlangan bronlar.
- GMV.
- Platforma komissiyasi.
- Refund summasi.
- Ochiq nizolar.

## 16.2. User Management

- Foydalanuvchilar ro‘yxati.
- Qidirish.
- Filtrlash.
- Profil ko‘rish.
- Holatini o‘zgartirish.
- Vaqtincha bloklash.
- Shikoyatlar tarixi.

## 16.3. Listing Management

- E'lonlar.
- Moderatsiya.
- Tasdiqlash.
- Rad etish.
- Sabab ko‘rsatish.
- E'lonni yashirish.
- Shikoyatlar.

## 16.4. Booking Management

- Barcha bronlar.
- Status.
- Host.
- Renter.
- Buyurtma summasi.
- To‘lov holati.
- Yetkazish holati.
- Tarix.

## 16.5. Dispute Management

- Nizo ro‘yxati.
- Sabab.
- Rasmlar va dalillar.
- Tomonlar izohi.
- Admin qarori.
- Qaror tarixi.

## 16.6. CMS

Admin:
- Homepage banner.
- FAQ.
- Statik sahifalar.
- E'lonlar uchun tavsiyalar.
- Blog kontenti (keyingi bosqich).

---

# 17. DATABASE ARCHITECTURE

DBMS: PostgreSQL.

ORM: Prisma.

Asosiy jadvallar:

```text
users
user_profiles
user_roles
verification_requests

regions
cities
districts
addresses

listings
listing_images
listing_accessories
listing_games
availability

bookings
booking_events
booking_participants

payments
payment_events
refunds
payouts
ledger_entries
commissions

deposits
handover_records
handover_photos

conversations
messages

reviews
disputes
dispute_evidence

favorites
notifications
notification_preferences

admin_actions
audit_logs
system_settings
```

## 17.1. Asosiy bog‘lanishlar

```mermaid
erDiagram
    USERS ||--o{ LISTINGS : owns
    USERS ||--o{ BOOKINGS : rents
    LISTINGS ||--o{ BOOKINGS : receives
    LISTINGS ||--o{ LISTING_IMAGES : contains
    BOOKINGS ||--o{ PAYMENTS : has
    BOOKINGS ||--o{ REFUNDS : may_have
    BOOKINGS ||--o{ REVIEWS : receives
    BOOKINGS ||--o{ DISPUTES : may_have
    BOOKINGS ||--o{ HANDOVER_RECORDS : has
    USERS ||--o{ MESSAGES : sends
    USERS ||--o{ NOTIFICATIONS : receives
    BOOKINGS ||--o{ BOOKING_EVENTS : records
    PAYMENTS ||--o{ PAYMENT_EVENTS : records
    USERS ||--o{ FAVORITES : saves
    LISTINGS ||--o{ FAVORITES : saved_in

    USERS {
      uuid id PK
      string phone
      string full_name
      string status
      timestamp created_at
    }

    LISTINGS {
      uuid id PK
      uuid owner_id FK
      string model
      bigint daily_price
      bigint deposit_amount
      string status
    }

    BOOKINGS {
      uuid id PK
      uuid renter_id FK
      uuid listing_id FK
      date start_date
      date end_date
      bigint total_amount
      string status
    }

    PAYMENTS {
      uuid id PK
      uuid booking_id FK
      bigint amount
      string provider
      string status
    }

    REVIEWS {
      uuid id PK
      uuid booking_id FK
      uuid author_id FK
      int rating
    }
```

## 17.2. Database talablari

- UUID primary key.
- Foreign key constraints.
- Soft delete zarur bo‘lgan jadvallarda.
- `created_at`, `updated_at`.
- Pul qiymatlari integer ko‘rinishida tiyinlarda.
- Telefon raqami unique.
- Bronlar uchun sana to‘qnashuvini DB darajasida ham himoyalash.
- Payment va ledger operatsiyalari tranzaksion.
- Muhim ma'lumotlar audit log bilan qayd qilinadi.

---

# 18. TECHNICAL ARCHITECTURE

## 18.1. Frontend

- Next.js.
- TypeScript.
- Tailwind CSS.
- shadcn/ui.
- React Hook Form.
- Zod.
- TanStack Query.

Vazifalar:
- Responsive UI.
- SSR va SEO.
- Form validation.
- API integratsiyasi.
- User va Host dashboard.
- Admin interfeysi.

## 18.2. Backend

- NestJS.
- TypeScript.
- Prisma ORM.
- PostgreSQL.
- Redis.
- BullMQ.

Backend modullari:

```text
src/
├── auth/
├── users/
├── roles/
├── verification/
├── locations/
├── listings/
├── availability/
├── bookings/
├── payments/
├── commissions/
├── deposits/
├── payouts/
├── handovers/
├── messaging/
├── reviews/
├── disputes/
├── notifications/
├── admin/
├── analytics/
└── common/
```

## 18.3. Infrastructure

- Docker.
- Docker Compose.
- Nginx.
- VPS yoki cloud hosting.
- PostgreSQL backup.
- S3-compatible storage.
- HTTPS.
- CI/CD.

## 18.4. Arxitektura uslubi

MVP uchun Modular Monolith.

Mikroservislar ishlatilmaydi.

Modullar mustaqil biznes logikasiga ega bo‘ladi. Kelajakda yuklama oshsa, ayrim modullar alohida servisga ajratilishi mumkin.

---

# 19. API ARCHITECTURE

Base URL:

`/api/v1`

## 19.1. Authentication

```http
POST /auth/register
POST /auth/send-otp
POST /auth/verify-otp
POST /auth/login
POST /auth/logout
POST /auth/refresh
GET  /auth/me
```

## 19.2. Users

```http
GET    /users/me
PATCH  /users/me
GET    /users/:id
POST   /users/verification
GET    /users/verification/status
```

## 19.3. Listings

```http
GET    /listings
GET    /listings/:slug
POST   /listings
PATCH  /listings/:id
DELETE /listings/:id
POST   /listings/:id/images
GET    /host/listings
```

## 19.4. Search

```http
GET /search
GET /locations/regions
GET /locations/cities
GET /locations/districts
GET /listings/featured
```

## 19.5. Availability

```http
GET  /listings/:id/availability
POST /host/listings/:id/availability
```

## 19.6. Bookings

```http
POST  /bookings
GET   /bookings
GET   /bookings/:id
POST  /bookings/:id/approve
POST  /bookings/:id/reject
POST  /bookings/:id/cancel
POST  /bookings/:id/start
POST  /bookings/:id/complete
```

## 19.7. Payments

```http
POST /payments/create
GET  /payments/:id
POST /payments/callback/payme
POST /payments/callback/click
POST /payments/:id/refund
```

Callback endpointlari faqat tegishli provayder protokoli va autentifikatsiyasi asosida ishlaydi.

## 19.8. Reviews

```http
POST /reviews
GET  /listings/:id/reviews
GET  /users/:id/reviews
```

## 19.9. Messaging

```http
GET  /conversations
POST /conversations
GET  /conversations/:id/messages
POST /conversations/:id/messages
```

## 19.10. Admin

```http
GET   /admin/dashboard
GET   /admin/users
PATCH /admin/users/:id/status

GET   /admin/listings
POST  /admin/listings/:id/approve
POST  /admin/listings/:id/reject

GET   /admin/bookings
GET   /admin/payments
GET   /admin/disputes
POST  /admin/disputes/:id/resolve
```

Barcha API endpointlari authentication, authorization va server-side validation bilan himoyalanadi.

---

# 20. UI/UX DESIGN TALABLARI

## 20.1. Design direction

Konsept: Premium Gaming Marketplace.

Uslub:
- Minimalist.
- Zamonaviy.
- Premium.
- Gaming estetikasi.
- Ishonchli marketplace ko‘rinishi.

## 20.2. Ranglar

Boshlang‘ich rang palitrasi:

| Element | Rang |
|---|---|
| Primary background | #0B0D12 |
| Secondary background | #151923 |
| Primary accent | #7C5CFC |
| Secondary accent | #A78BFA |
| Main text | #F8FAFC |
| Secondary text | #94A3B8 |
| Success | #22C55E |
| Error | #EF4444 |
| Border | #272D3A |

## 20.3. Typography

- Inter.
- Manrope.

## 20.4. Components

- Navbar.
- Footer.
- Search bar.
- Product card.
- Filter sidebar.
- Date picker.
- Price calculator.
- Booking widget.
- Modal.
- Drawer.
- Form controls.
- Toast notifications.
- Status badges.
- Dashboard charts.
- Tables.

## 20.5. Responsive design

Desktop: 1440px va undan yuqori.

Laptop: 1024–1439px.

Tablet: 768–1023px.

Mobile: 320–767px.

Barcha asosiy funksiyalar mobil brauzerda ham ishlashi shart.

---

# 21. SECURITY REQUIREMENTS

## 21.1. Authentication

- OTP verification.
- Secure session management.
- Refresh token rotation.
- Password hashing.
- Rate limiting.

## 21.2. Authorization

RBAC:
- Guest.
- Renter.
- Host.
- Admin.
- Super Admin.

Har bir API so‘rovda foydalanuvchi huquqi tekshiriladi.

## 21.3. Payment Security

- Callback signature verification.
- Idempotency.
- Transaction consistency.
- Duplicate payment protection.
- Audit logging.

## 21.4. Data Security

- HTTPS.
- Sensitive data encryption.
- Environment variables.
- Database backups.
- Minimal access permissions.
- File upload validation.

## 21.5. Anti-fraud

- Bir telefon orqali ko‘p akkaunt yaratishni cheklash.
- Shubhali bookinglarni belgilash.
- Shubhali tranzaksiyalarni aniqlash.
- Takroriy bekor qilishlarni kuzatish.
- Soxta sharhlarni aniqlash.

---

# 22. NON-FUNCTIONAL REQUIREMENTS

## Performance

- Public sahifalar tez ochilishi.
- Rasmlar optimallashtirilishi.
- API javoblari odatiy so‘rovlar uchun maqsadli 500 ms ichida.
- Qidiruv natijalari pagination bilan.
- Cache strategiyasi.

## Availability

- Maqsadli uptime: 99.5%.
- Avtomatik backup.
- Monitoring.
- Xatolar haqida alert.

## Scalability

- Modular backend.
- Queue-based notifications.
- Database indexing.
- CDN va image optimization.

## SEO

- SSR.
- Meta title va description.
- Sitemap.
- Robots.txt.
- Canonical URL.
- Open Graph.
- Structured data.

## Accessibility

- Keyboard navigation.
- Yetarli kontrast.
- Form label'lar.
- Screen reader uchun semantik HTML.

---

# 23. TESTING VA QA

## 23.1. Unit Testing

- Price calculation.
- Booking validation.
- Commission calculation.
- Payment state transitions.
- Availability validation.

## 23.2. Integration Testing

- Authentication.
- Database.
- Booking.
- Payment callbacks.
- Notifications.
- Refund.

## 23.3. End-to-End Testing

Asosiy ssenariy:

1. Renter ro‘yxatdan o‘tadi.
2. Host ro‘yxatdan o‘tadi.
3. Host PS5 e'lonini joylashtiradi.
4. Admin e'lonni tasdiqlaydi.
5. Renter PS5 qidiradi.
6. Bron yaratadi.
7. Host tasdiqlaydi.
8. Renter to‘lov qiladi.
9. Konsol topshiriladi.
10. Ijara yakunlanadi.
11. Konsol qaytariladi.
12. Bron yopiladi.
13. Sharh yoziladi.

## 23.4. Security Testing

- Unauthorized access.
- IDOR.
- SQL injection.
- XSS.
- CSRF (arxitekturaga tegishli bo‘lsa).
- Rate limiting.
- Broken access control.
- Payment callback forgery.
- Booking race conditions.

## 23.5. Acceptance Criteria

Loyiha quyidagi shartlar bajarilganda MVP sifatida qabul qilinadi:

- Foydalanuvchi ro‘yxatdan o'ta oladi.
- Host e'lon joylashtira oladi.
- Admin e'lonni moderatsiya qiladi.
- Renter konsol qidiradi.
- Sana bo‘yicha bron yaratadi.
- Bron to‘lov jarayonidan o'tadi.
- To‘lov server tomonidan tasdiqlanadi.
- Bir konsolga bir vaqtning o‘zida zid bronlar yaratilmaydi.
- Delivery va Pickup ishlaydi.
- Admin barcha asosiy operatsiyalarni boshqara oladi.
- Platforma mobil va desktop brauzerlarda ishlaydi.

---

# 24. DEPLOYMENT VA DEVOPS

## Muhitlar

Development:
- Local development.
- Docker Compose.
- Test database.

Staging:
- Beta versiya.
- Payment sandbox.
- Test foydalanuvchilar.

Production:
- HTTPS.
- Production database.
- Backup.
- Monitoring.
- Real payment integratsiyasi.

## Deployment tarkibi

```text
Production Server
│
├── Nginx
│
├── Frontend
│   └── Next.js
│
├── Backend
│   └── NestJS
│
├── PostgreSQL
│
├── Redis
│
├── Background Worker
│
└── Monitoring
```

CI/CD:
1. Git push.
2. Automated tests.
3. Build.
4. Docker image.
5. Staging deploy.
6. Approval.
7. Production deploy.

Database migrationlar backup va rollback rejasi bilan amalga oshiriladi.

---

# 25. MVP DEVELOPMENT ROADMAP

| Bosqich | Ish | Muddat |
|---|---|---|
| 1 | TZ va biznes qoidalari | 1-hafta |
| 2 | Figma UI/UX | 1–2-hafta |
| 3 | Backend foundation | 2-hafta |
| 4 | Authentication va users | 2–3-hafta |
| 5 | Listings va catalog | 3–4-hafta |
| 6 | Booking system | 4–5-hafta |
| 7 | Payment integration | 5–6-hafta |
| 8 | Host va Admin dashboard | 6–7-hafta |
| 9 | QA va Security | 7–8-hafta |
| 10 | Beta launch | 8-hafta |

Muddat jamoa hajmi, integratsiya va tashqi provayderlar tayyorligiga bog‘liq.

---

# 26. KEY PERFORMANCE INDICATORS (KPI)

Birinchi uch oy uchun rejalashtirilgan maqsadlar:

| KPI | Target |
|---|---:|
| Ro‘yxatdan o‘tgan foydalanuvchilar | 500 |
| Faol Host | 50 |
| Faol Listing | 100 |
| Muvaffaqiyatli bronlar | 100 |
| Booking completion rate | 80%+ |
| O‘rtacha reyting | 4.5+/5 |
| Takroriy mijozlar | 20%+ |

Asosiy North Star Metric:

**Completed Rentals — muvaffaqiyatli yakunlangan ijara buyurtmalari.**

---

# 27. MVP VA KELAJAKDAGI FUNKSIYALAR

## MVP — Birinchi reliz

- Web platforma.
- O‘zbek va rus tillari.
- Authentication.
- User va Host rollari.
- Listing management.
- Search va filter.
- Booking.
- Host approval.
- Online payment.
- Delivery/Pickup.
- Admin panel.
- Notifications.
- Basic reviews.
- Basic dispute management.

## Version 2.0

- Click integratsiyasi.
- Kengaytirilgan Host analytics.
- Avtomatik payout.
- Murakkab depozit boshqaruvi.
- Advanced chat.
- Referral system.
- Promo codes.
- Advanced fraud detection.

## Version 3.0

- Android ilova.
- iOS ilova.
- Dynamic pricing.
- Recommendation engine.
- Kengaytirilgan loyalty program.
- Boshqa gaming qurilmalari.

---

# 28. LOYIHA DOIRASIGA KIRMAYDIGAN ISHLAR

Birinchi relizda quyidagilar majburiy emas:

- PlayStation sotish.
- O‘yinlarni alohida sotish.
- Gaming turnirlar.
- Cloud gaming.
- PS masofaviy o‘yin xizmati.
- Konsol ta'mirlash marketplace'i.
- Android/iOS native ilova.
- Xalqaro bozor.

Bu funksiyalar kelajakdagi rivojlanish uchun saqlanadi.

---

# 29. LOYIHA UCHUN MUHIM HUQUQIY VA OPERATSION SHARTLAR

Production launch'dan oldin:

1. Platformaning yuridik faoliyat shakli belgilanadi.
2. Foydalanuvchi va Host shartnomalari tayyorlanadi.
3. Shaxsiy ma'lumotlarni qayta ishlash talablari tekshiriladi.
4. To‘lov provayderi bilan merchant shartnomasi tuziladi.
5. Host'ga pul o'tkazish mexanizmi kelishiladi.
6. Depozit va zararlarni qoplash tartibi huquqiy tekshiruvdan o'tadi.
7. Iste'molchilar huquqlariga tegishli talablar bajariladi.
8. Platformaning javobgarlik chegaralari aniq belgilanadi.

---

# 30. YAKUNIY LOYIHA NATIJASI

Ushbu texnik topshiriq asosida quyidagi mahsulot yaratilishi kerak:

**RentPlay — O‘zbekistonda PlayStation ijarasi uchun professional P2P Marketplace.**

Yakuniy mahsulot tarkibi:

- Responsive public website.
- Renter dashboard.
- Host dashboard.
- Admin dashboard.
- Backend REST API.
- PostgreSQL database.
- Payment integration.
- Booking engine.
- Delivery/Pickup management.
- Notification system.
- Security va monitoring.
- Texnik hujjatlar.
- Automated tests.

**Asosiy loyiha prinsipi:**

RentPlay oddiy e'lonlar sayti bo‘lmasligi kerak. U e'londan boshlab bron, to‘lov, topshirish, qaytarish va baholashgacha bo‘lgan butun ijara jarayonini boshqaradigan marketplace bo‘lishi kerak.

**Hujjat yakuni — RentPlay Technical Specification v1.0.**
