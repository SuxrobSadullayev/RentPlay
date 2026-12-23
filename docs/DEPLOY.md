# RentPlay — serverga joylash (deploy)

Bitta Linux server (Ubuntu 24.04, 2 CPU / 4 GB RAM — MVP uchun yetarli) va domen (`rentplay.uz` o'rniga o'zingiznikini yozing).

> ⚠️ Bu fayllar (`backend/Dockerfile`, `frontend/Dockerfile`, `docker-compose.prod.yml`, `infra/nginx/nginx.conf`) yozilgan, lekin ishlab chiqish
> muhitida Docker yo'qligi sababli **hali build qilib sinalmagan**. Birinchi deploy'ni staging serverda qiling.

## Tuzilma

```
Internet ──► nginx (80/443) ─┬─ /api/v1/*, /api/v1/ws ──► api (uvicorn, 2 worker) ──► postgres
                             │                              ▲                        redis (rate limit, chat Pub/Sub)
                             ├─ qolgan hammasi ──► web (Next.js) ┘ (server tomonda: API_ORIGIN=http://api:8000)
                             │   sahifalar, /_next/static, robots.txt, sitemap.xml, BFF: /api/auth/*, /api/backend/*
                             └─ /media/listings ── diskdan (umumiy media volume)
             scheduler: har 5 daqiqada `python -m app.cli tick`
             migrate:   har deploy'da `alembic upgrade head` (bir martalik)
```

Tashqariga faqat nginx ochiq. Postgres, Redis, API va web faqat Docker ichki tarmog'ida.

Haqiqiy mijoz IP'si (login rate limit, sessiyalar ro'yxati): nginx `X-Forwarded-For`'ni o'zi `$remote_addr` bilan
yozadi (mijoz yuborgan qiymat ustiga emas). Next.js uni faqat `TRUST_PROXY_HEADERS=true` bo'lganda backend'ga uzatadi
(`web` servisida yoqilgan), backend esa `--proxy-headers` bilan o'qiydi. Sayt sahifalari streaming bilan keladi
(statik qobiq darhol), shuning uchun nginx'da `proxy_buffering off`.

## 1. Server tayyorlash (bir marta)

```bash
sudo apt update && sudo apt install -y docker.io docker-compose-v2 certbot ufw
sudo ufw allow OpenSSH && sudo ufw allow 80 && sudo ufw allow 443 && sudo ufw enable
git clone git@github.com:SuxrobSadullayev/rentplay.git && cd rentplay
git checkout main          # production faqat main'dan
```

## 2. Sozlamalar

```bash
cp .env.production.example .env.production
nano .env.production       # HAR BIR bo'sh qiymatni to'ldiring
chmod 600 .env.production  # faqat egasi o'qiydi
```

Ilova to'liq bo'lmagan production sozlamalari bilan **ishga tushmaydi**: Redis, Eskiz, Payme, https manzillar shart
(`app/core/config.py`, `_production_is_safe`). Xato matni nima yetishmayotganini aytadi.

## 3. TLS sertifikat (bir marta)

```bash
sudo mkdir -p /var/www/certbot
sudo certbot certonly --standalone -d rentplay.uz -d www.rentplay.uz   # nginx hali ishlamayotganda
```

Yangilash: `sudo certbot renew --webroot -w /var/www/certbot && docker compose -f docker-compose.prod.yml exec nginx nginx -s reload` (cron, oyiga bir marta).

## 4. Ishga tushirish

```bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
docker compose -f docker-compose.prod.yml ps          # hammasi "healthy" / "running"
curl https://rentplay.uz/api/v1/health
curl -sI https://rentplay.uz/uz | grep -i content-security-policy   # sayt + CSP
curl https://rentplay.uz/robots.txt                                   # Sitemap: https://rentplay.uz/sitemap.xml
```

`web` obrazi build paytida `SITE_URL` (= `FRONTEND_URL`) ni oladi: robots.txt va sitemap.xml shu manzil bilan
tayyorlanadi. Domen o'zgarsa — `--build` bilan qayta yig'ing.

Birinchi marta:

```bash
docker compose -f docker-compose.prod.yml exec api python -m app.cli seed-locations
docker compose -f docker-compose.prod.yml exec api python -m app.cli create-superadmin --phone +998XXXXXXXXX
```

## 5. Tashqi xizmatlar

- **Payme** (biznes kabinet): endpoint manzili `https://rentplay.uz/api/v1/payments/payme`. Avval sandbox'da
  (`PAYME_CHECKOUT_URL=https://checkout.test.paycom.uz`, staging serverda) Payme testlaridan o'ting, keyin production kalit.
- **Eskiz**: kabinetda SMS shablonini tasdiqlating. Matn `app/modules/auth/service.py` dagi OTP matniga aynan mos
  bo'lishi kerak, aks holda SMS ketmaydi.

## 6. Yangilash (har deploy)

```bash
git pull origin main
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

`migrate` avtomatik ishlaydi; u muvaffaqiyatsiz bo'lsa, yangi API ishga tushmaydi (eski versiya ishlashda davom etadi).
Migratsiyalar ma'lumotga xavfsiz yozilgan (expand → migrate → contract, CLAUDE.md).

## 7. Zaxira nusxa (backup)

```bash
# /etc/cron.d/rentplay-backup — har kecha 03:00
0 3 * * * root cd /root/rentplay && docker compose -f docker-compose.prod.yml exec -T postgres \
  pg_dump -U rentplay rentplay | gzip > /backups/rentplay-$(date +\%F).sql.gz
```

Rasmlar `media` volume'da: `docker run --rm -v rentplay_media:/m -v /backups:/b alpine tar czf /b/media-$(date +%F).tgz -C /m .`
Zaxirani **boshqa** joyga ham ko'chiring va oyiga bir marta qayta tiklashni sinab ko'ring.

## 8. Loglar

```bash
docker compose -f docker-compose.prod.yml logs -f api        # API
docker compose -f docker-compose.prod.yml logs -f web        # sayt (Next.js)
docker compose -f docker-compose.prod.yml logs -f scheduler  # davriy ishlar
```

## Keyinroq (MVP'dan keyin)

- Rasmlar uchun S3 (`core/storage.py` ga `S3Storage`; yopiq fayllar — presigned URL).
- SMS/Telegram/email bildirishnomalari uchun navbat (ARQ) — `notifications` jadvali allaqachon outbox.
- Monitoring (xatolar uchun Sentry, server uchun uptime tekshiruvi).
