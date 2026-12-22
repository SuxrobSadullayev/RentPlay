import { defaultLocale, isLocale, type Locale } from "./config";

/**
 * `Accept-Language` sarlavhasidan eng mos tilni tanlaydi.
 * Masalan: "ru-RU,ru;q=0.9,en;q=0.8" → "ru". Mos til bo'lmasa — o'zbekcha.
 * Kutubxonasiz yozildi: bizda faqat ikki til, to'liq RFC 4647 kerak emas.
 */
export function negotiateLocale(header: string | null | undefined): Locale {
  if (!header) return defaultLocale;

  const candidates = header
    .split(",")
    .map((part, index) => {
      const [tag = "", ...params] = part.trim().split(";");
      const qParam = params.find((p) => p.trim().startsWith("q="));
      const q = qParam ? Number.parseFloat(qParam.trim().slice(2)) : 1;
      return { lang: tag.toLowerCase().split("-")[0], q: Number.isFinite(q) ? q : 0, index };
    })
    .filter((c) => c.q > 0)
    // Avval sifat (q) bo'yicha, teng bo'lsa sarlavhadagi tartib bo'yicha.
    .sort((a, b) => b.q - a.q || a.index - b.index);

  for (const { lang } of candidates) {
    if (isLocale(lang)) return lang;
  }
  return defaultLocale;
}
