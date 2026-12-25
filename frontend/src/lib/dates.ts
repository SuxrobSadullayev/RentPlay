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

/** Vaqt "15:14" (Toshkent). */
export function formatTime(iso: string): string {
  return parts(iso).time;
}

/** Berilgan vaqt Toshkentda qaysi kun: "YYYY-MM-DD" (chatdagi kun ajratgichlari uchun). */
export function tashkentDay(iso: string): string {
  const p = parts(iso);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/**
 * "Kun oxirigacha" muddati qaysi kunga tegishli. Backend uni keyingi kunning 00:00 vaqti qilib yozadi:
 * "21-dekabr 00:00" deb ko'rsatish chalg'itadi, aslida bu 20-dekabr oxiri.
 */
export function deadlineDay(iso: string): string {
  return tashkentDay(new Date(Date.parse(iso) - 1).toISOString());
}

/** Toshkent bo'yicha bugungi sana "YYYY-MM-DD" ko'rinishida (backend `clock.today()` bilan bir xil). */
export function todayInTashkent(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(now);
}

/** "2026-12-22" + n kun → "2027-01-05". Vaqt mintaqasidan qat'i nazar (UTC kunlari bilan hisoblanadi). */
export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Ikki sana orasidagi kunlar (ikkalasi ham kiradi): 22 → 24 = 3 kun. */
export function inclusiveDays(start: string, end: string): number {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1;
}

/** Faqat sana (vaqtsiz) "22-dekabr" / "22 декабря" — kalendar va bron oraliqlari uchun. */
export function formatDay(isoDate: string, locale: Locale): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (locale === "uz") return `${d}-${UZ_MONTHS[m - 1]}`;
  return new Intl.DateTimeFormat(intlLocale[locale], { day: "numeric", month: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

/** Oy sarlavhasi: "Dekabr 2026" / "Декабрь 2026". */
export function formatMonth(year: number, month: number, locale: Locale): string {
  if (locale === "uz") {
    const name = UZ_MONTHS[month - 1];
    return `${name[0].toUpperCase()}${name.slice(1)} ${year}`;
  }
  const s = new Intl.DateTimeFormat(intlLocale[locale], { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, 1)),
  );
  return s.charAt(0).toUpperCase() + s.slice(1).replace(" г.", "");
}
