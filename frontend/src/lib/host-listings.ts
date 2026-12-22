import type { components } from "@/lib/api/schema";
import { CONDITIONS, CONSOLE_MODELS, type Condition, type ConsoleModel } from "@/lib/catalog-params";
import { sumToTiyin, tiyinToSum } from "@/lib/format";

export type OwnListing = components["schemas"]["ListingOwnerOut"];
export type ListingStatus = components["schemas"]["ListingStatus"];
export type Block = components["schemas"]["BlockOut"];
export type ListingCreate = components["schemas"]["ListingCreateIn"];
export type ListingUpdate = components["schemas"]["ListingUpdateIn"];

/**
 * E'lon yaratish qadamlari (TZ 8). TZ'da rasmlar 2-qadam, lekin backend e'lonni faqat narx va shahar bilan
 * yaratadi (`ListingCreateIn`), rasm esa mavjud e'longa yuklanadi. Shuning uchun dastlabki 4 qadam brauzerda
 * to'planadi, 4-qadamda qoralama (DRAFT) yaratiladi, rasmlar va kalendar undan keyin keladi.
 */
export const STEPS = ["console", "kit", "pricing", "location", "photos", "calendar", "publish"] as const;
export type Step = (typeof STEPS)[number];
/** Shu qadamlar formadagi maydonlarni saqlaydi; qolganlari (rasm, kalendar, e'lon qilish) alohida API. */
export const FORM_STEPS = ["console", "kit", "pricing", "location"] as const satisfies readonly Step[];
export type FormStep = (typeof FORM_STEPS)[number];

/** Backend chegaralari (listings/schemas.py) — so'mda. */
export const LIMITS = {
  titleMin: 5,
  titleMax: 120,
  descriptionMin: 20, // moderatsiyaga yuborish sharti (service.MIN_DESCRIPTION)
  descriptionMax: 5000,
  yearMin: 2013,
  controllersMax: 8,
  itemMax: 80,
  gamesMax: 50,
  accessoriesMax: 20,
  dailyMin: 1_000,
  dailyMax: 5_000_000,
  depositMax: 50_000_000,
  deliveryMax: 500_000,
  minDaysMax: 30,
  maxDaysMax: 90,
  addressMin: 5,
  addressMax: 300,
  noteMax: 200,
  images: 10,
  imageMb: 10,
} as const;

export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

/** Forma qiymatlari: input'lar matn bilan ishlaydi, raqamga yuborishda aylantiriladi. Pul — so'mda. */
export type ListingForm = {
  title: string;
  description: string;
  console_model: ConsoleModel | "";
  condition: Condition | "";
  manufacture_year: string;
  controllers_count: string;
  has_hdmi_cable: boolean;
  has_power_cable: boolean;
  has_charging_cable: boolean;
  games: string[];
  accessories: string[];
  daily_price: string;
  deposit_amount: string;
  min_rental_days: string;
  max_rental_days: string;
  city_id: string;
  district_id: string;
  pickup_available: boolean;
  delivery_available: boolean;
  pickup_address: string;
  delivery_price: string;
};

export const EMPTY_FORM: ListingForm = {
  title: "",
  description: "",
  console_model: "",
  condition: "",
  manufacture_year: "",
  controllers_count: "1",
  has_hdmi_cable: true,
  has_power_cable: true,
  has_charging_cable: false,
  games: [],
  accessories: [],
  daily_price: "",
  deposit_amount: "0",
  min_rental_days: "1",
  max_rental_days: "",
  city_id: "",
  district_id: "",
  pickup_available: true,
  delivery_available: false,
  pickup_address: "",
  delivery_price: "",
};

export function toForm(l: OwnListing): ListingForm {
  return {
    title: l.title,
    description: l.description,
    console_model: l.console_model,
    condition: l.condition,
    manufacture_year: l.manufacture_year?.toString() ?? "",
    controllers_count: String(l.controllers_count),
    has_hdmi_cable: l.has_hdmi_cable,
    has_power_cable: l.has_power_cable,
    has_charging_cable: l.has_charging_cable,
    games: [...l.games],
    accessories: [...l.accessories],
    daily_price: String(tiyinToSum(l.daily_price)),
    deposit_amount: String(tiyinToSum(l.deposit_amount)),
    min_rental_days: String(l.min_rental_days),
    max_rental_days: l.max_rental_days?.toString() ?? "",
    city_id: l.city.id,
    district_id: l.district?.id ?? "",
    pickup_available: l.pickup_available,
    delivery_available: l.delivery_available,
    pickup_address: l.pickup_address ?? "",
    delivery_price: l.delivery_price === null ? "" : String(tiyinToSum(l.delivery_price)),
  };
}

/** Xato kalitlari lug'atdagi `hostListing.errors` bilan bir xil. */
export type FieldError =
  | "required"
  | "titleLength"
  | "descriptionLength"
  | "year"
  | "controllers"
  | "itemLength"
  | "tooManyGames"
  | "tooManyAccessories"
  | "dailyPrice"
  | "deposit"
  | "minDays"
  | "maxDays"
  | "maxBelowMin"
  | "deliveryPrice"
  | "address"
  | "noFulfillment";

export type Errors = Partial<Record<keyof ListingForm, FieldError>>;

/** Butun son va chegarada bo'lsa — son, aks holda null. "1 500" kabi probellar olib tashlanadi. */
export function parseWhole(value: string, min: number, max: number): number | null {
  const clean = value.replace(/\s/g, "");
  if (!/^\d+$/.test(clean)) return null;
  const n = Number(clean);
  return n >= min && n <= max ? n : null;
}

/** Ro'yxat elementlari: bo'sh joylar olinadi, takrorlar (katta-kichik harf farqisiz) birlashtiriladi. */
export function cleanItems(items: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of items) {
    const item = raw.trim().replace(/\s+/g, " ");
    const key = item.toLocaleLowerCase();
    if (item && !seen.has(key)) {
      seen.add(key);
      result.push(item);
    }
  }
  return result;
}

export function validateStep(step: FormStep, f: ListingForm, currentYear: number): Errors {
  const e: Errors = {};
  if (step === "console") {
    const title = f.title.trim();
    if (!title) e.title = "required";
    else if (title.length < LIMITS.titleMin || title.length > LIMITS.titleMax) e.title = "titleLength";
    const description = f.description.trim();
    if (description.length < LIMITS.descriptionMin || description.length > LIMITS.descriptionMax) {
      e.description = "descriptionLength";
    }
    if (!f.console_model) e.console_model = "required";
    if (!f.condition) e.condition = "required";
    if (f.manufacture_year.trim() && parseWhole(f.manufacture_year, LIMITS.yearMin, currentYear) === null) {
      e.manufacture_year = "year";
    }
  }
  if (step === "kit") {
    if (parseWhole(f.controllers_count, 0, LIMITS.controllersMax) === null) e.controllers_count = "controllers";
    const games = cleanItems(f.games);
    const accessories = cleanItems(f.accessories);
    if (games.some((g) => g.length > LIMITS.itemMax)) e.games = "itemLength";
    else if (games.length > LIMITS.gamesMax) e.games = "tooManyGames";
    if (accessories.some((a) => a.length > LIMITS.itemMax)) e.accessories = "itemLength";
    else if (accessories.length > LIMITS.accessoriesMax) e.accessories = "tooManyAccessories";
  }
  if (step === "pricing") {
    if (parseWhole(f.daily_price, LIMITS.dailyMin, LIMITS.dailyMax) === null) e.daily_price = "dailyPrice";
    if (parseWhole(f.deposit_amount, 0, LIMITS.depositMax) === null) e.deposit_amount = "deposit";
    const min = parseWhole(f.min_rental_days, 1, LIMITS.minDaysMax);
    if (min === null) e.min_rental_days = "minDays";
    if (f.max_rental_days.trim()) {
      const max = parseWhole(f.max_rental_days, 1, LIMITS.maxDaysMax);
      if (max === null) e.max_rental_days = "maxDays";
      else if (min !== null && max < min) e.max_rental_days = "maxBelowMin";
    }
  }
  if (step === "location") {
    if (!f.city_id) e.city_id = "required";
    if (!f.pickup_available && !f.delivery_available) e.pickup_available = "noFulfillment";
    const address = f.pickup_address.trim();
    if (f.pickup_available && (address.length < LIMITS.addressMin || address.length > LIMITS.addressMax)) {
      e.pickup_address = "address";
    }
    if (f.delivery_available && parseWhole(f.delivery_price, 0, LIMITS.deliveryMax) === null) {
      e.delivery_price = "deliveryPrice";
    }
  }
  return e;
}

/** Bitta qadam maydonlari backend shaklida (PATCH). Faqat validateStep xatosiz bo'lganda chaqiriladi. */
export function stepPayload(step: FormStep, f: ListingForm): ListingUpdate {
  const whole = (v: string) => Number(v.replace(/\s/g, ""));
  switch (step) {
    case "console":
      return {
        title: f.title.trim(),
        description: f.description.trim(),
        console_model: f.console_model || undefined,
        condition: f.condition || undefined,
        manufacture_year: f.manufacture_year.trim() ? whole(f.manufacture_year) : null,
      };
    case "kit":
      return {
        controllers_count: whole(f.controllers_count),
        has_hdmi_cable: f.has_hdmi_cable,
        has_power_cable: f.has_power_cable,
        has_charging_cable: f.has_charging_cable,
        games: cleanItems(f.games),
        accessories: cleanItems(f.accessories),
      };
    case "pricing":
      return {
        daily_price: sumToTiyin(whole(f.daily_price)),
        deposit_amount: sumToTiyin(whole(f.deposit_amount)),
        min_rental_days: whole(f.min_rental_days),
        max_rental_days: f.max_rental_days.trim() ? whole(f.max_rental_days) : null,
      };
    case "location": {
      const address = f.pickup_address.trim();
      return {
        city_id: f.city_id,
        district_id: f.district_id || null,
        pickup_available: f.pickup_available,
        delivery_available: f.delivery_available,
        // Olib ketish o'chirilsa ham manzil saqlanib qoladi — keyin yana yoqilsa qayta yozish shart emas.
        pickup_address: address.length >= LIMITS.addressMin ? address : null,
        delivery_price: f.delivery_available ? sumToTiyin(whole(f.delivery_price)) : null,
      };
    }
  }
}

/** Yangi e'lon: 4 ta qadam bitta so'rovda (POST /listings). */
export function createPayload(f: ListingForm): ListingCreate {
  const c = stepPayload("console", f);
  const k = stepPayload("kit", f);
  const p = stepPayload("pricing", f);
  const l = stepPayload("location", f);
  if (!c.title || !c.console_model || !c.condition || p.daily_price == null || !l.city_id) {
    throw new Error("createPayload: form is not validated");
  }
  return {
    title: c.title,
    description: c.description ?? "",
    console_model: c.console_model,
    condition: c.condition,
    manufacture_year: c.manufacture_year ?? null,
    controllers_count: k.controllers_count ?? 1,
    has_hdmi_cable: k.has_hdmi_cable ?? true,
    has_power_cable: k.has_power_cable ?? true,
    has_charging_cable: k.has_charging_cable ?? false,
    games: k.games ?? [],
    accessories: k.accessories ?? [],
    daily_price: p.daily_price,
    deposit_amount: p.deposit_amount ?? 0,
    min_rental_days: p.min_rental_days ?? 1,
    max_rental_days: p.max_rental_days ?? null,
    city_id: l.city_id,
    district_id: l.district_id ?? null,
    pickup_available: l.pickup_available ?? true,
    delivery_available: l.delivery_available ?? false,
    pickup_address: l.pickup_address ?? null,
    delivery_price: l.delivery_price ?? null,
  };
}

/** Qaysi qadamda birinchi xato bor (yangi e'lonni yaratishdan oldin hammasi qayta tekshiriladi). */
export function firstInvalidStep(f: ListingForm, currentYear: number): FormStep | null {
  return FORM_STEPS.find((s) => Object.keys(validateStep(s, f, currentYear)).length > 0) ?? null;
}

/** Holatga qarab qaysi amallar mumkin — backend (listings/service.py) bilan bir xil. */
export function listingActions(status: ListingStatus) {
  return {
    edit: status === "DRAFT" || status === "REJECTED" || status === "ACTIVE" || status === "PAUSED",
    submit: status === "DRAFT" || status === "REJECTED",
    pause: status === "ACTIVE",
    resume: status === "PAUSED",
    archive: status !== "ARCHIVED",
    view: status === "ACTIVE",
  };
}

/** Moderatsiyaga yuborishdan oldin nima yetishmaydi (service._check_ready). */
export type ReadinessProblem = "description" | "fulfillment" | "address" | "photo";

export function readinessProblems(l: OwnListing): ReadinessProblem[] {
  const problems: ReadinessProblem[] = [];
  if (l.description.trim().length < LIMITS.descriptionMin) problems.push("description");
  if (!l.pickup_available && !l.delivery_available) problems.push("fulfillment");
  if (l.pickup_available && !l.pickup_address) problems.push("address");
  if (l.images.length === 0) problems.push("photo");
  return problems;
}

/** Rasmni brauzerda oldindan tekshirish (backend baribir qayta tekshiradi va WebP'ga o'giradi). */
export function imageProblem(file: { type: string; size: number }): "type" | "size" | null {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) return "type";
  if (file.size > LIMITS.imageMb * 1024 * 1024) return "size";
  return null;
}

/** Rasm tartibini o'zgartirish: `from` o'rnidagini `to` o'rniga ko'chiradi. 0-o'rin — asosiy rasm. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const result = [...items];
  if (from < 0 || from >= result.length || to < 0 || to >= result.length) return result;
  const [item] = result.splice(from, 1);
  result.splice(to, 0, item);
  return result;
}

export const isStep = (value: string | undefined): value is Step => (STEPS as readonly string[]).includes(value ?? "");

export { CONDITIONS, CONSOLE_MODELS };
