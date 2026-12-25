import type { components } from "@/lib/api/schema";

/**
 * Bildirishnomalar (TZ 15). Backend matnni o'zbekcha tayyorlab yozadi (`notifications/service.py`, `TEMPLATES`).
 * O'zbek tilida aynan shu matn ko'rsatiladi. Rus tilida `type` bo'yicha lug'atdagi andoza olinadi va
 * sanalar/kunlar/summa backend matnidan ajratib qo'yiladi. Andoza yo'q yoki kerakli raqam topilmasa — backend matni.
 */
export type Notification = components["schemas"]["NotificationOut"];
export type NotificationsPage = components["schemas"]["NotificationsPage"];
export type NotificationText = { title: string; body: string };
export type NotificationTemplates = Partial<Record<string, NotificationText>>;

export const notificationKeys = {
  all: ["notifications"] as const,
  latest: ["notifications", "latest"] as const,
  page: ["notifications", "page"] as const,
};

export const NOTIFICATIONS_PAGE_SIZE = 20;
export const BELL_SIZE = 8;

/** Backend sanalar oralig'ini "24.12–26.12" ko'rinishida yozadi. */
const DATES = /\d{2}\.\d{2}–\d{2}\.\d{2}/;
const NUMBER = /\d+/;
/** Summa: "150 000 so'm". */
const AMOUNT = /(\d[\d\s]*?)\s*so'm/;

export function localizeNotification(
  n: { type: string; title: string; body: string },
  templates: NotificationTemplates,
): NotificationText {
  const original = { title: n.title, body: n.body };
  const template = templates[n.type];
  if (!template) return original;
  let body = template.body;
  if (body.includes("{dates}")) {
    const dates = n.body.match(DATES)?.[0];
    if (!dates) return original;
    body = body.replace("{dates}", dates);
  }
  if (body.includes("{days}")) {
    const days = n.body.match(NUMBER)?.[0];
    if (!days) return original;
    body = body.replace("{days}", days);
  }
  if (body.includes("{amount}")) {
    const amount = n.body.match(AMOUNT)?.[1];
    if (!amount) return original;
    body = body.replace("{amount}", amount);
  }
  return { title: template.title, body };
}

/** Bildirishnoma qaysi sahifaga olib boradi: bron sahifasi yoki (adminga) pul qaytarish navbati. */
export function notificationPath(n: { type: string; booking_id: string | null }): string | null {
  if (n.type === "admin.refund_pending") return "/admin/bookings?status=REFUND_PENDING";
  if (n.type.startsWith("payout.")) return "/host/earnings";
  return n.booking_id ? `/bookings/${n.booking_id}` : null;
}
