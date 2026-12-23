import type { NextConfig } from "next";

/**
 * Xavfsizlik sarlavhalari har bir sahifaga qo'shiladi.
 * HSTS bu yerda emas: uni nginx (TLS tugaydigan joy) qo'yadi.
 * Content-Security-Policy bu yerda emas: unga har so'rovda yangi nonce kerak, shuning uchun uni `src/proxy.ts` qo'yadi.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

/** Backend manzili (server tomonda). E'lon rasmlari shu yerdan `/media/listings/*` orqali beriladi. */
const apiOrigin = process.env.API_ORIGIN ?? "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
  // Docker obrazi uchun: `.next/standalone/server.js` + faqat kerakli node_modules (frontend/Dockerfile).
  // Lokal production sinovi: `npm run start:standalone`.
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  /**
   * Ochiq e'lon rasmlari saytning o'z domenidan: `/media/listings/...` → backend.
   * Production'da bu yo'lni nginx o'zi beradi (infra/nginx), bu qoida dev va nginx'siz ishga tushirish uchun.
   * Faqat `listings/` — boshqa fayllar (chat, dalolatnoma, nizo dalillari) imzolangan havola orqali:
   * `/api/v1/files/<key>?exp&sig` (backend `FILES_BASE_URL=/api/v1/files`). Imzosiz yoki muddati o'tgan havolani
   * backend 403 bilan rad etadi, shuning uchun bu yo'l ham shunchaki backend'ga uzatiladi.
   */
  async rewrites() {
    return [
      { source: "/media/listings/:path*", destination: `${apiOrigin}/media/listings/:path*` },
      { source: "/api/v1/files/:path*", destination: `${apiOrigin}/api/v1/files/:path*` },
      // Real vaqt (chat, bildirishnomalar): WebSocket ham saytning o'z domenidan. Production'da nginx beradi.
      { source: "/api/v1/ws", destination: `${apiOrigin}/api/v1/ws` },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
