/**
 * Saytning ochiq manzili (sxema + domen, yo'lsiz): canonical/hreflang havolalari, sitemap va robots uchun.
 * Production'da `SITE_URL=https://<domen>` majburiy; dev'da localhost.
 */
export const SITE_URL = (process.env.SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
