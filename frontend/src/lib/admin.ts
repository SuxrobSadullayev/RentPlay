import type { components } from "@/lib/api/schema";
import { addDays, todayInTashkent } from "@/lib/dates";

/**
 * Admin paneli (TZ 16) uchun sof mantiq. Bu yerdagi qoidalar backend'ning nusxasi — faqat keraksiz tugmalarni
 * yashirish uchun. Haqiqiy tekshiruv doim backend'da (`admin/service.py`): frontend'ni chetlab o'tgan so'rov ham
 * 403 oladi.
 */
export type AdminUser = components["schemas"]["AdminUserOut"];
export type Dashboard = components["schemas"]["DashboardOut"];
export type AuditLog = components["schemas"]["AuditLogOut"];
export type Role = components["schemas"]["Role"];
export type UserStatus = components["schemas"]["UserStatus"];
export type Page<T> = { items: T[]; total: number; limit: number; offset: number };

export const ADMIN_PAGE_SIZE = 20;
export const USER_STATUSES = ["ACTIVE", "BLOCKED", "DELETED"] as const satisfies readonly UserStatus[];
export const ROLES = ["RENTER", "HOST", "ADMIN", "SUPER_ADMIN"] as const satisfies readonly Role[];
export const BLOCK_REASON_MAX = 500;
/** Bloklash muddatlari (kun). `null` — muddatsiz. */
export const BLOCK_DAYS = [1, 3, 7, 30, null] as const;
export type BlockDays = (typeof BLOCK_DAYS)[number];

export const isStaff = (roles: readonly string[]) => roles.includes("ADMIN") || roles.includes("SUPER_ADMIN");
export const isSuperAdmin = (roles: readonly string[]) => roles.includes("SUPER_ADMIN");

type Person = { id: string; roles: readonly string[] };

/**
 * Nega bu foydalanuvchining holatini o'zgartirib bo'lmaydi (`null` — mumkin). `change_status` bilan bir xil tartib:
 * o'zini — yo'q; super adminni API orqali — yo'q; boshqa adminni — faqat super admin.
 */
export function statusBlockReason(actor: Person, target: Person): "self" | "superAdmin" | "staff" | null {
  if (actor.id === target.id) return "self";
  if (isSuperAdmin(target.roles)) return "superAdmin";
  if (isStaff(target.roles) && !isSuperAdmin(actor.roles)) return "staff";
  return null;
}

/** ADMIN rolini berish/olish — faqat super admin, o'ziga emas; faol bo'lmaganga berilmaydi (`USER_INACTIVE`). */
export function roleActions(actor: Person, target: Person & { is_active: boolean }): { grant: boolean; revoke: boolean } {
  if (!isSuperAdmin(actor.roles) || actor.id === target.id || isSuperAdmin(target.roles)) {
    return { grant: false, revoke: false };
  }
  const admin = target.roles.includes("ADMIN");
  return { grant: !admin && target.is_active, revoke: admin };
}

/** Bloklash so'rovi tanasi. Sabab majburiy (backend ham shuni talab qiladi), muddat — hozirdan N kun. */
export function blockPayload(reason: string, days: BlockDays, now: Date = new Date()) {
  const text = reason.trim();
  if (!text) return { ok: false as const, problem: "reasonRequired" as const };
  if (text.length > BLOCK_REASON_MAX) return { ok: false as const, problem: "reasonTooLong" as const };
  const until = days === null ? null : new Date(now.getTime() + days * 86_400_000).toISOString();
  return { ok: true as const, body: { status: "BLOCKED" as const, reason: text, blocked_until: until } };
}

/**
 * Qidiruv matni. Telefon raqam bazada "+998901112233" ko'rinishida, admin esa "90 111 22 33" deb yozishi mumkin —
 * raqamga o'xshasa, faqat raqamlarni qoldiramiz (backend qism-satr bo'yicha qidiradi).
 */
export function normalizeUserQuery(raw: string): string {
  const q = raw.trim();
  if (/^[+\d\s()-]+$/.test(q) && q.replace(/\D/g, "").length >= 3) return q.replace(/\D/g, "");
  return q;
}

export const DASHBOARD_RANGES = ["all", "today", "week", "month"] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];

/** Dashboard davri → `date_from`/`date_to` (Toshkent kunlari, ikkalasi ham kiradi). "all" — filtrsiz. */
export function rangeDates(range: DashboardRange, today: string = todayInTashkent()): { date_from?: string; date_to?: string } {
  switch (range) {
    case "today":
      return { date_from: today, date_to: today };
    case "week":
      return { date_from: addDays(today, -6), date_to: today };
    case "month":
      return { date_from: addDays(today, -29), date_to: today };
    case "all":
      return {};
  }
}

/** URL'dagi `?page=` → 1 dan boshlanadigan sahifa raqami (yaroqsiz qiymat — 1). */
export function pageParam(raw: string | null): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 10_000 ? n : 1;
}

export function pageCount(total: number, size: number = ADMIN_PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / size));
}

/** Ro'yxat so'rovi uchun query satr: bo'sh qiymatlar yozilmaydi, sahifa → limit/offset. */
export function listQuery(params: Record<string, string | undefined>, page: number, size: number = ADMIN_PAGE_SIZE): string {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) q.set(key, value);
  q.set("limit", String(size));
  q.set("offset", String((page - 1) * size));
  return q.toString();
}

/** URL'dagi qiymat ruxsat etilganlardan biri bo'lsa — o'zi, aks holda `undefined` (backend 422 olmasin). */
export function oneOf<T extends string>(allowed: readonly T[], raw: string | null): T | undefined {
  return raw !== null && (allowed as readonly string[]).includes(raw) ? (raw as T) : undefined;
}

// ------------------------------------------------------------------ F8b: moderatsiya

export type AdminListing = components["schemas"]["ListingAdminOut"];
export type ListingStatus = components["schemas"]["ListingStatus"];
export type AdminReview = components["schemas"]["ReviewAdminOut"];
export type MessageReport = components["schemas"]["MessageReportOut"];
export type AdminMessage = components["schemas"]["MessageOut"];

/** E'lonlar sahifasidagi holat filtrlari; "" — hammasi. Moderatsiya navbati birinchi. */
export const LISTING_FILTERS = ["PENDING_MODERATION", "ACTIVE", "HIDDEN", "REJECTED", "PAUSED", "DRAFT", "ARCHIVED"] as const satisfies readonly ListingStatus[];

/** `listings/service.py`: approve/reject — faqat PENDING_MODERATION, hide — ACTIVE/PAUSED, unhide — HIDDEN. */
export function moderationActions(status: ListingStatus) {
  return {
    approve: status === "PENDING_MODERATION",
    reject: status === "PENDING_MODERATION",
    hide: status === "ACTIVE" || status === "PAUSED",
    unhide: status === "HIDDEN",
  };
}

/** Backend sxemalaridagi chegaralar: RejectIn (5–500), HideIn (3–500), ResolveReportIn (3–500), chatni o'qish sababi (5–300). */
export const REASON_LIMITS = {
  listing: { min: 5, max: 500 },
  review: { min: 3, max: 500 },
  report: { min: 3, max: 500 },
  chatRead: { min: 5, max: 300 },
} as const;
export type ReasonKind = keyof typeof REASON_LIMITS;

export function reasonProblem(text: string, kind: ReasonKind): "short" | "long" | null {
  const length = text.trim().length;
  if (length < REASON_LIMITS[kind].min) return "short";
  if (length > REASON_LIMITS[kind].max) return "long";
  return null;
}

/** "true"/"false" URL qiymati → boolean filtr (`hidden`, `resolved`); boshqa qiymat — filtrsiz. */
export function boolParam(raw: string | null): "true" | "false" | undefined {
  return raw === "true" || raw === "false" ? raw : undefined;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** URL'dagi ID backend'ga yuborishdan oldin tekshiriladi (noto'g'ri ID 422 emas, 404 bo'lsin). */
export function isUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID.test(value);
}
