# RentPlay — frontend

Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · shadcn/ui · TanStack Query.

## Ishga tushirish

```bash
npm install
cp .env.example .env.local
npm run dev            # http://localhost:3000 → /uz ga yo'naltiradi
```

Backend `http://127.0.0.1:8000` da ishlab turishi kerak (`backend/` ga qarang).

## Buyruqlar

| Buyruq | Vazifasi |
|---|---|
| `npm run dev` | development server |
| `npm run build` / `npm start` | production build va uni ishga tushirish |
| `npm run typecheck` | TypeScript tekshiruvi |
| `npm run lint` | ESLint |
| `npm test` | Vitest unit testlar |
| `npm run e2e` | Playwright end-to-end testlar (pastga qarang) |
| `npm run api:pull` | backend'dan `openapi.json` ni yangilash (server/DB kerak emas) |
| `npm run api:types` | `openapi.json` → `src/lib/api/schema.ts` |

## E2E testlar (Playwright)

Haqiqiy brauzerda ishlab turgan sayt + backend + bazaga qarshi: ochiq sahifalar (telefon o'lchamida ham), bron oqimi
(ijarachi so'raydi → chatda kontakt yashiriladi, host uni WebSocket orqali ko'radi → host tasdiqlaydi → ijarachi bekor
qiladi), har sahifada accessibility (axe-core, WCAG 2.2 AA) + CSP buzilishi + JS xatosi yo'qligi, admin huquqlari.

- Brauzer YUKLANMAYDI — kompyuterdagi Google Chrome ishlatiladi (`channel: "chrome"`).
- Avval backend va sayt ishlab turishi kerak (`npm run dev` yoki production build).
- `cp .env.e2e.example .env.e2e` va lokal test akkauntlarini yozing (ijarachi, faol e'loni bor host, admin).
  Akkauntlar bo'lmasa, kirish talab qiladigan testlar o'tkazib yuboriladi.
- Production build'ga qarshi: `E2E_BASE_URL=http://localhost:3001 npm run e2e` — qat'iy CSP faqat production'da.
- Yiqilgan test uchun: `npx playwright show-report` (skrinshot va trace).

