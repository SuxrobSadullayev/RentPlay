/**
 * Til sozlamalari (TZ 1.5): o'zbek tili asosiy, rus tili qo'shimcha.
 * Bu fayl ham serverda (proxy, layout), ham brauzerda ishlatiladi —
 * shuning uchun unda faqat oddiy qiymatlar bor, server API yo'q.
 */
export const locales = ["uz", "ru"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "uz";

/** Foydalanuvchi tanlagan til shu cookie'da saqlanadi (keyingi tashrifda shu til ochiladi). */
export const LOCALE_COOKIE = "NEXT_LOCALE";

export function isLocale(value: string | undefined | null): value is Locale {
  return value != null && (locales as readonly string[]).includes(value);
}

/** Sana, son va pulni formatlash uchun Intl locale nomi. */
export const intlLocale: Record<Locale, string> = {
  uz: "uz-UZ",
  ru: "ru-RU",
};

/** Til tanlagichda ko'rinadigan nomlar (har bir til o'z nomi bilan). */
export const localeLabels: Record<Locale, string> = {
  uz: "O'zbekcha",
  ru: "Русский",
};
