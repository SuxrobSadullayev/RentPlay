import type { components } from "@/lib/api/schema";
import { passedStatus, type Booking, type BookingStatus, type Viewer } from "@/lib/bookings";
import { addDays } from "@/lib/dates";
import { imageProblem } from "@/lib/host-listings";

export type HandoverRecord = components["schemas"]["HandoverRecordOut"];
export type Dispute = components["schemas"]["DisputeOut"];
export type DisputeCategory = components["schemas"]["DisputeCategory"];
export type DisputeOpenIn = components["schemas"]["DisputeOpenIn"];
export type DepositStatus = components["schemas"]["DepositStatus"];

/** Backend chegaralari (core/config.py, handovers/router.py, disputes/schemas.py) bilan bir xil. */
export const HANDOVER_LIMITS = {
  minPhotos: 2,
  maxPhotos: 8,
  controllersMax: 8,
  noteMin: 3,
  noteMax: 1000,
  disputeMin: 10,
  disputeMax: 2000,
  evidenceMax: 2000,
} as const;

/** Komplektatsiya — e'londa, topshirishda va qaytarishda bir xil to'rtta maydon. */
export const KIT_FIELDS = ["controllers_count", "has_hdmi_cable", "has_power_cable", "has_charging_cable"] as const;
export type KitField = (typeof KIT_FIELDS)[number];
export type Kit = { controllers_count: number; has_hdmi_cable: boolean; has_power_cable: boolean; has_charging_cable: boolean };

export type KitDifference = { field: KitField; expected: number | boolean; actual: number | boolean };

/**
 * Komplektatsiyani solishtirish: topshirish ↔ e'lon, qaytarish ↔ topshirish.
 * Backend ham `differences` beradi, lekin faqat o'zbekcha matn — biz tarjima qilish uchun maydonlar bo'yicha hisoblaymiz.
 */
export function kitDifferences(actual: Kit, expected: Kit): KitDifference[] {
  return KIT_FIELDS.filter((f) => actual[f] !== expected[f]).map((f) => ({ field: f, expected: expected[f], actual: actual[f] }));
}

/**
 * Topshirish/qaytarish tugmalari (handovers/service.py holatlar mashinasi bilan bir xil):
 *
 *     PAID ─host: topshirish─► READY_FOR_HANDOVER ─renter: "oldim"─► ACTIVE
 *     ACTIVE ─renter: qaytarish─► RETURN_PENDING ─host: qabul─► COMPLETED  (yoki zarar → nizo)
 *
 * `handOverFrom` — host topshira oladigan eng erta kun (ijara boshlanishidan bir kun oldin).
 */
export function handoverActions(status: BookingStatus, viewer: Viewer, startDate: string, today: string) {
  const handOverFrom = addDays(startDate, -1);
  const paidForHost = viewer === "HOST" && status === "PAID";
  return {
    handOver: paidForHost && today >= handOverFrom,
    handOverFrom: paidForHost && today < handOverFrom ? handOverFrom : null,
    confirmStart: viewer === "RENTER" && status === "READY_FOR_HANDOVER",
    returnConsole: viewer === "RENTER" && status === "ACTIVE",
    complete: viewer === "HOST" && status === "RETURN_PENDING",
  };
}

/** Kim, qachon, qanday nizo ocha oladi — disputes/service.py `OPEN_RULES` bilan bir xil. */
export function disputeCategories(
  status: BookingStatus,
  viewer: Viewer,
  dates: Pick<Booking, "start_date" | "end_date">,
  today: string,
): DisputeCategory[] {
  switch (`${status}:${viewer}`) {
    case "PAID:HOST":
      // "Ijarachi kelmadi" — faqat boshlanish kunidan. Kun oxirigacha xabar berilmasa, pul ijarachiga avtomatik qaytadi.
      return today >= dates.start_date ? ["RENTER_NO_SHOW"] : [];
    case "READY_FOR_HANDOVER:HOST": {
      // Dalolatnoma to'ldirilgan, lekin ijarachi tasdiqlamadi: bron o'zi yopilmaydi, host faqat nizo orqali chiqa oladi.
      const found: DisputeCategory[] = [];
      if (today >= dates.start_date) found.push("RENTER_NO_SHOW");
      if (today > dates.end_date) found.push("NOT_RETURNED");
      return [...found, "OTHER"];
    }
    case "READY_FOR_HANDOVER:RENTER":
      return ["NOT_AS_DESCRIBED", "MISSING_ITEMS", "OTHER"];
    case "ACTIVE:RENTER":
      return ["NOT_AS_DESCRIBED", "OTHER"];
    case "ACTIVE:HOST":
      // "Qaytarmayapti" faqat ijara muddati tugagandan keyin.
      return today > dates.end_date ? ["NOT_RETURNED", "OTHER"] : ["OTHER"];
    case "RETURN_PENDING:HOST":
      return ["DAMAGE", "MISSING_ITEMS", "OTHER"];
    default:
      return [];
  }
}

/** Yagona tur — "ijarachi kelmadi" (to'langan bron): tur tanlanmaydi, tugma va oyna oddiy so'z bilan yoziladi. */
export function onlyNoShow(categories: readonly DisputeCategory[]): boolean {
  return categories.length === 1 && categories[0] === "RENTER_NO_SHOW";
}

/**
 * Zararni qoplash summasini faqat host talab qiladi. "Ijarachi kelmadi"da summa yo'q: admin to'lovning o'zi
 * kimga o'tishini hal qiladi (backend CLAIM_HOST_ONLY, CLAIM_NOT_ALLOWED).
 */
export function claimAllowed(viewer: Viewer, category: DisputeCategory): boolean {
  return viewer === "HOST" && category !== "RENTER_NO_SHOW";
}

/**
 * Dalolatnomalar faqat konsol topshirilgan bronda bor. Holatning o'zi yetarli emas: nizo ham, pul qaytarish ham
 * topshirishdan oldin bo'lishi mumkin (ijarachi kelmadi, to'langan bron bekor qilindi).
 */
export function hasHandoverRecords(booking: Pick<Booking, "events">): boolean {
  return passedStatus(booking, "READY_FOR_HANDOVER");
}

// ============================================================ dalolatnoma formasi

export type KitForm = Kit & { condition_note: string; photos: File[] };
export type KitError = "controllers" | "noteShort" | "noteLong" | "photosFew" | "photosMany" | "photoType" | "photoSize";
export type KitErrors = Partial<Record<"controllers_count" | "condition_note" | "photos", KitError>>;

export function validateKitForm(f: KitForm): KitErrors {
  const errors: KitErrors = {};
  if (!Number.isInteger(f.controllers_count) || f.controllers_count < 0 || f.controllers_count > HANDOVER_LIMITS.controllersMax) {
    errors.controllers_count = "controllers";
  }
  const note = f.condition_note.trim();
  if (note.length < HANDOVER_LIMITS.noteMin) errors.condition_note = "noteShort";
  else if (note.length > HANDOVER_LIMITS.noteMax) errors.condition_note = "noteLong";

  const bad = f.photos.map(imageProblem).find((p) => p !== null);
  if (f.photos.length < HANDOVER_LIMITS.minPhotos) errors.photos = "photosFew";
  else if (f.photos.length > HANDOVER_LIMITS.maxPhotos) errors.photos = "photosMany";
  else if (bad === "type") errors.photos = "photoType";
  else if (bad === "size") errors.photos = "photoSize";
  return errors;
}

/** Multipart forma (rasm bilan birga JSON yuborib bo'lmaydi). Faqat tekshirilgan formadan chaqiriladi. */
export function kitFormData(f: KitForm, extra: Record<string, boolean> = {}): FormData {
  const data = new FormData();
  for (const photo of f.photos) data.append("photos", photo);
  data.append("controllers_count", String(f.controllers_count));
  data.append("condition_note", f.condition_note.trim());
  for (const field of ["has_hdmi_cable", "has_power_cable", "has_charging_cable"] as const) {
    data.append(field, String(f[field]));
  }
  for (const [key, value] of Object.entries(extra)) data.append(key, String(value));
  return data;
}

/** Nizo matni: backend bo'sh joylarni olib tashlab 10–2000 belgini talab qiladi. */
export function disputeTextProblem(text: string): "short" | "long" | null {
  const length = text.trim().length;
  if (length < HANDOVER_LIMITS.disputeMin) return "short";
  if (length > HANDOVER_LIMITS.disputeMax) return "long";
  return null;
}
