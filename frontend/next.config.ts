import type { NextConfig } from "next";

/**
 * Xavfsizlik sarlavhalari har bir sahifaga qo'shiladi.
 * HSTS bu yerda emas: uni nginx (TLS tugaydigan joy) qo'yadi.
 * Content-Security-Policy nonce bilan F9 (sifat) bosqichida qo'shiladi.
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
   * Faqat `listings/` — boshqa fayllar (chat, dalolatnoma) imzolangan havola orqali.
   */
  async rewrites() {
    return [{ source: "/media/listings/:path*", destination: `${apiOrigin}/media/listings/:path*` }];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
