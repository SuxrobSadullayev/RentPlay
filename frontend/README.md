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
| `npm run api:pull` | backend'dan `openapi.json` ni yangilash (server/DB kerak emas) |
| `npm run api:types` | `openapi.json` → `src/lib/api/schema.ts` |
