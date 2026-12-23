import { intlLocale, type Locale } from "@/i18n/config";

/**
 * Pul backend'da butun son, TIYINDA saqlanadi (1 so'm = 100 tiyin): float xatolari bo'lmasligi uchun.
 * Ekranga chiqarishda so'mga aylantiramiz. Narxlar butun so'm bo'lgani uchun kasr ko'rsatilmaydi.
 */
export function tiyinToSum(tiyin: number): number {
  return Math.trunc(tiyin / 100);
}

/** 1250000000 tiyin → "12 500 000 so'm" (uz) yoki "12 500 000 сум" (ru). */
export function formatUZS(tiyin: number, locale: Locale): string {
  const amount = new Intl.NumberFormat(intlLocale[locale], { maximumFractionDigits: 0 })
    .format(tiyinToSum(tiyin))
    // Brauzerlar orasida bir xil ko'rinishi uchun maxsus probellarni oddiy bo'sh joyga almashtiramiz.
    .replace(/[  ,]/g, " ");
  return `${amount} ${locale === "ru" ? "сум" : "so'm"}`;
}

/** So'mda kiritilgan qiymatni (forma) backend uchun tiyinga aylantiradi. */
export function sumToTiyin(sum: number): number {
  return Math.round(sum * 100);
}

/** Butun son guruhlab: 12345 → "12 345" (ikkala tilda bir xil, oddiy probel bilan). */
export function formatCount(value: number): string {
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 }).format(value).replace(/[\u00a0\u202f]/g, " ");
}
