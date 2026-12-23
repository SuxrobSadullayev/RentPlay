# RentPlay frontend (Next.js) — production obrazi. docker-compose.prod.yml'dagi `web` servisi.
# Uch bosqich: bog'liqliklar → build → faqat ishga tushirish uchun kerakli fayllar (standalone, ~150 MB).

FROM node:22-alpine AS deps
WORKDIR /app
# Ba'zi native paketlar (sharp va h.k.) alpine (musl) ustida glibc moslik qatlamini so'raydi.
RUN apk add --no-cache libc6-compat
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# Build paytida kerak: robots.txt va sitemap.xml shu manzil bilan oldindan tayyorlanadi.
ARG SITE_URL
# Backend build paytida odatda ishlamaydi — ochiq ma'lumotlar (shaharlar, e'lonlar) xato bo'lsa bo'sh qaytadi va
# faqat bir necha soniya keshlanadi, ya'ni ishga tushgach backend'dan olinadi (`src/lib/api/public.ts`).
ARG API_ORIGIN=http://api:8000
ENV SITE_URL=$SITE_URL API_ORIGIN=$API_ORIGIN
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN test -n "$SITE_URL" || (echo "SITE_URL build argumenti kerak (masalan https://rentplay.uz)" && exit 1)
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# Root bo'lmagan foydalanuvchi (backend obrazidagi kabi).
RUN adduser -D -u 10001 web
# standalone = server.js + faqat kerakli node_modules; statik fayllar va public alohida nusxalanadi.
COPY --from=builder --chown=web:web /app/.next/standalone ./
COPY --from=builder --chown=web:web /app/.next/static ./.next/static
COPY --from=builder --chown=web:web /app/public ./public
USER web
EXPOSE 3000
CMD ["node", "server.js"]
