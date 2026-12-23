import { catalogSearch, type ConsoleModel } from "@/lib/catalog-params";

/**
 * Bosh sahifa hero'sidagi reklama slaydlari. Ma'lumot jonli: backend `GET /listings/models` (model bo'yicha
 * faol e'lonlar soni va eng arzon narx). E'loni yo'q oila uchun slayd ko'rsatilmaydi — "PS5 bor" deb reklama
 * qilib, bo'sh katalogga olib bormaymiz. Oxirgi slayd doim hostlar uchun ("konsolingizni ijaraga bering").
 */
export type ModelSummary = { console_model: ConsoleModel; listings_count: number; min_daily_price: number };

export const PROMO_GROUPS = [
  { id: "ps5", models: ["PS5", "PS5_DIGITAL", "PS5_SLIM", "PS5_SLIM_DIGITAL"] },
  { id: "ps5pro", models: ["PS5_PRO"] },
  { id: "ps4", models: ["PS4", "PS4_SLIM", "PS4_PRO"] },
] as const satisfies readonly { id: string; models: readonly ConsoleModel[] }[];

export type PromoGroupId = (typeof PROMO_GROUPS)[number]["id"];

export type PromoSlide =
  | { id: PromoGroupId; models: ConsoleModel[]; count: number; minPrice: number }
  | { id: "host" };

export function buildPromoSlides(summary: readonly ModelSummary[]): PromoSlide[] {
  const slides: PromoSlide[] = [];
  for (const group of PROMO_GROUPS) {
    const rows = summary.filter((s) => (group.models as readonly ConsoleModel[]).includes(s.console_model) && s.listings_count > 0);
    if (rows.length === 0) continue;
    slides.push({
      id: group.id,
      // Katalog havolasi faqat e'loni bor modellarga — natija hech qachon bo'sh chiqmaydi.
      models: group.models.filter((m) => rows.some((r) => r.console_model === m)),
      count: rows.reduce((sum, r) => sum + r.listings_count, 0),
      minPrice: Math.min(...rows.map((r) => r.min_daily_price)),
    });
  }
  slides.push({ id: "host" });
  return slides;
}

/** Slayd havolasi: oila modellari bilan filtrlangan katalog yoki host sahifasi. */
export function promoHref(slide: PromoSlide): string {
  return slide.id === "host" ? "/host" : `/catalog${catalogSearch({ console_model: slide.models })}`;
}

/** Aylanma indeks: oxiridan keyin boshiga, boshidan oldin oxiriga. */
export function nextIndex(index: number, total: number, step: number): number {
  if (total <= 0) return 0;
  return (((index + step) % total) + total) % total;
}
