import { intlLocale, type Locale } from "@/i18n/config";

/** Sana va vaqt doim Toshkent vaqtida ko'rsatiladi (backend ham "bugun"ni Asia/Tashkent bo'yicha hisoblaydi). */
const TIME_ZONE = "Asia/Tashkent";

/**
 * Brauzerlarning ko'pchiligida o'zbekcha oy nomlari yo'q (Intl "2026 M12 22" chiqaradi),
 * shuning uchun o'zbek tilida oy nomini o'zimiz qo'yamiz. Raqamlar baribir Intl'dan, Toshkent vaqtida.
 */
const UZ_MONTHS = [
  "yanvar", "fevral", "mart", "aprel", "may", "iyun",
  "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr",
];

function parts(iso: string) {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: TIME_ZONE,
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(new Date(iso))
      .map((p) => [p.type, p.value]),
  );
  return {
    year: values.year,
    month: Number(values.month),
    day: Number(values.day),
    time: `${values.hour}:${values.minute}`,
  };
}

/** "22-dekabr, 2026" (uz) yoki "22 декабря 2026 г." (ru). */
export function formatDate(iso: string, locale: Locale): string {
  if (locale === "uz") {
    const p = parts(iso);
    return `${p.day}-${UZ_MONTHS[p.month - 1]}, ${p.year}`;
  }
  return new Intl.DateTimeFormat(intlLocale[locale], { dateStyle: "long", timeZone: TIME_ZONE }).format(new Date(iso));
}

/** "22-dekabr, 2026, 15:14" (uz) yoki "22 дек. 2026 г., 15:14" (ru). */
export function formatDateTime(iso: string, locale: Locale): string {
  if (locale === "uz") return `${formatDate(iso, locale)}, ${parts(iso).time}`;
  return new Intl.DateTimeFormat(intlLocale[locale], {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: TIME_ZONE,
  }).format(new Date(iso));
}
