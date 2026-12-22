import { addDays, inclusiveDays, todayInTashkent } from "@/lib/dates";
import { sumToTiyin } from "@/lib/format";

/**
 * Katalog filtrlari (TZ 5.1–5.2) sahifa URL'ida saqlanadi: havolani ulashish, "orqaga" tugmasi va SEO uchun.
 *
 * URL — foydalanuvchi qo'lidagi ma'lumot, shuning uchun bu yerda TOZALANADI: noto'g'ri qiymat jimgina
 * tashlab yuboriladi va backend'ga hech qachon 422 beradigan so'rov ketmaydi.
 * Narxlar URL'da so'mda (odam o'qiy oladigan), backend'ga tiyinda yuboriladi.
 */

export const CONSOLE_MODELS = ["PS5", "PS5_DIGITAL", "PS5_SLIM", "PS5_SLIM_DIGITAL", "PS5_PRO", "PS4", "PS4_SLIM", "PS4_PRO"] as const;
export const CONDITIONS = ["NEW", "EXCELLENT", "GOOD", "FAIR"] as const;
export const SORTS = ["newest", "price_asc", "price_desc", "rating"] as const;
export const PAGE_SIZE = 12;
/** Backend bilan bir xil: ijara oralig'i 90 kundan kam. */
const MAX_RANGE_DAYS = 90;

export type ConsoleModel = (typeof CONSOLE_MODELS)[number];
export type Condition = (typeof CONDITIONS)[number];
export type Sort = (typeof SORTS)[number];

export type CatalogFilters = {
  city_id?: string;
  district_id?: string;
  console_model: ConsoleModel[];
  condition: Condition[];
  /** so'mda */
  min_price?: number;
  max_price?: number;
  max_deposit?: number;
  delivery: boolean;
  pickup: boolean;
  min_rating?: number;
  start_date?: string;
  end_date?: string;
  sort: Sort;
  page: number;
};

type RawParams = Record<string, string | string[] | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function all(raw: RawParams, key: string): string[] {
  const v = raw[key];
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
}
function one(raw: RawParams, key: string): string | undefined {
  return all(raw, key)[0];
}
function oneOf<T extends string>(values: readonly T[], v: string | undefined): v is T {
  return v !== undefined && (values as readonly string[]).includes(v);
}
function wholeNumber(v: string | undefined, max = 1_000_000_000): number | undefined {
  if (!v || !/^\d{1,10}$/.test(v)) return undefined;
  const n = Number(v);
  return n <= max ? n : undefined;
}
function validDate(v: string | undefined): string | undefined {
  if (!v || !DATE.test(v)) return undefined;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : undefined;
}

export function parseCatalogParams(raw: RawParams, today: string = todayInTashkent()): CatalogFilters {
  const f: CatalogFilters = {
    console_model: [...new Set(all(raw, "console_model").filter((m) => oneOf(CONSOLE_MODELS, m)))] as ConsoleModel[],
    condition: [...new Set(all(raw, "condition").filter((c) => oneOf(CONDITIONS, c)))] as Condition[],
    delivery: one(raw, "delivery") === "1",
    pickup: one(raw, "pickup") === "1",
    sort: "newest",
    page: 1,
  };

  const city = one(raw, "city_id");
  if (city && UUID.test(city)) {
    f.city_id = city;
    const district = one(raw, "district_id");
    // Tuman faqat shahar tanlanganda ma'noga ega.
    if (district && UUID.test(district)) f.district_id = district;
  }

  f.min_price = wholeNumber(one(raw, "min_price"));
  f.max_price = wholeNumber(one(raw, "max_price"));
  if (f.min_price !== undefined && f.max_price !== undefined && f.min_price > f.max_price) {
    [f.min_price, f.max_price] = [f.max_price, f.min_price];
  }
  f.max_deposit = wholeNumber(one(raw, "max_deposit"));

  const rating = wholeNumber(one(raw, "min_rating"), 5);
  if (rating !== undefined && rating >= 1) f.min_rating = rating;

  // Sanalar faqat juftlikda, bugundan boshlab, 90 kundan qisqa oraliq bo'lsa qabul qilinadi.
  const start = validDate(one(raw, "start_date"));
  const end = validDate(one(raw, "end_date"));
  if (start && end && start >= today && end >= start && inclusiveDays(start, end) <= MAX_RANGE_DAYS) {
    f.start_date = start;
    f.end_date = end;
  }

  const sort = one(raw, "sort");
  if (oneOf(SORTS, sort)) f.sort = sort;
  const page = wholeNumber(one(raw, "page"), 1000);
  if (page && page >= 1) f.page = page;
  return f;
}

/** Filtrlarni yana URL query'ga aylantiradi (standart qiymatlar yozilmaydi — URL qisqa bo'ladi). */
export function catalogSearch(f: Partial<CatalogFilters>): string {
  const p = new URLSearchParams();
  if (f.city_id) p.set("city_id", f.city_id);
  if (f.city_id && f.district_id) p.set("district_id", f.district_id);
  for (const m of f.console_model ?? []) p.append("console_model", m);
  for (const c of f.condition ?? []) p.append("condition", c);
  if (f.min_price !== undefined) p.set("min_price", String(f.min_price));
  if (f.max_price !== undefined) p.set("max_price", String(f.max_price));
  if (f.max_deposit !== undefined) p.set("max_deposit", String(f.max_deposit));
  if (f.delivery) p.set("delivery", "1");
  if (f.pickup) p.set("pickup", "1");
  if (f.min_rating) p.set("min_rating", String(f.min_rating));
  if (f.start_date && f.end_date) {
    p.set("start_date", f.start_date);
    p.set("end_date", f.end_date);
  }
  if (f.sort && f.sort !== "newest") p.set("sort", f.sort);
  if (f.page && f.page > 1) p.set("page", String(f.page));
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Backend `GET /api/v1/listings` query'si (narxlar tiyinda, sahifa → offset). */
export function toApiQuery(f: CatalogFilters) {
  return {
    city_id: f.city_id,
    district_id: f.district_id,
    console_model: f.console_model.length ? f.console_model : undefined,
    condition: f.condition.length ? f.condition : undefined,
    min_price: f.min_price !== undefined ? sumToTiyin(f.min_price) : undefined,
    max_price: f.max_price !== undefined ? sumToTiyin(f.max_price) : undefined,
    max_deposit: f.max_deposit !== undefined ? sumToTiyin(f.max_deposit) : undefined,
    delivery: f.delivery || undefined,
    pickup: f.pickup || undefined,
    min_rating: f.min_rating,
    start_date: f.start_date,
    end_date: f.end_date,
    sort: f.sort,
    limit: PAGE_SIZE,
    offset: (f.page - 1) * PAGE_SIZE,
  };
}

/** Faol filtrlar soni (sort va sahifa hisoblanmaydi) — "Filtrlar (3)" tugmasi uchun. */
export function activeFilterCount(f: CatalogFilters): number {
  return (
    (f.city_id ? 1 : 0) +
    (f.district_id ? 1 : 0) +
    f.console_model.length +
    f.condition.length +
    (f.min_price !== undefined || f.max_price !== undefined ? 1 : 0) +
    (f.max_deposit !== undefined ? 1 : 0) +
    (f.delivery ? 1 : 0) +
    (f.pickup ? 1 : 0) +
    (f.min_rating ? 1 : 0) +
    (f.start_date ? 1 : 0)
  );
}

/** Hero qidiruvida faqat bitta sana tanlansa — bir kunlik ijara deb olamiz. */
export function completeRange(from: string, to: string): { start?: string; end?: string } {
  if (from && to) return { start: from, end: to };
  if (from) return { start: from, end: from };
  if (to) return { start: to, end: to };
  return {};
}

export { addDays };
