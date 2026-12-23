import type { MetadataRoute } from "next";
import { locales } from "@/i18n/config";
import { SITE_URL } from "@/lib/site";

/** Shaxsiy bo'limlar (har ikki tilda) va API indekslanmaydi; qolgani ochiq. Sahifalarning o'zida ham `noindex` bor. */
const PRIVATE = ["account", "admin", "bookings", "messages", "notifications", "host/listings", "login", "register", "forgot-password"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", ...locales.flatMap((locale) => PRIVATE.map((path) => `/${locale}/${path}`))],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
