import type { components } from "@/lib/api/schema";
import { addDays } from "@/lib/dates";

export type Booking = components["schemas"]["BookingOut"];
export type BookingStatus = components["schemas"]["BookingStatus"];
export type Quote = components["schemas"]["QuoteOut"];
export type Fulfillment = components["schemas"]["Fulfillment"];
export type CancellationTier = components["schemas"]["CancellationTierOut"];
export type CancelQuote = components["schemas"]["CancelQuoteOut"];
export type CancelIn = components["schemas"]["CancelIn"];

export const bookingKey = (id: string) => ["booking", id] as const;

/** Bron sahifasida kim qarayapti. Backend bir xil `BookingOut` beradi, rolni ID bo'yicha aniqlaymiz. */
export type Viewer = "RENTER" | "HOST";

export function viewerOf(booking: Booking, userId: string): Viewer | null {
  if (booking.renter.id === userId) return "RENTER";
  if (booking.host.id === userId) return "HOST";
  return null;
}

/**
 * Qaysi tugmalar ko'rinadi — backend qoidalari bilan bir xil (bookings/service.py).
 * Bu faqat qulaylik: tugma ko'rinmasa ham, ruxsatni baribir backend tekshiradi.
 * Bekor qilish: ikkala tomon ham, konsol topshirilguncha (to'lovdan keyin — siyosat bo'yicha, TZ 9.5).
 */
export function bookingActions(status: BookingStatus, viewer: Viewer) {
  const beforePayment = status === "PENDING_HOST" || status === "HOST_APPROVED" || status === "AWAITING_PAYMENT";
  return {
    approve: viewer === "HOST" && status === "PENDING_HOST",
    reject: viewer === "HOST" && status === "PENDING_HOST",
    pay: viewer === "RENTER" && (status === "HOST_APPROVED" || status === "AWAITING_PAYMENT"),
    cancel: beforePayment || status === "PAID",
  };
}

/** Bron shu holatdan o'tganmi (holatlar tarixi bo'yicha — hozirgi holatning o'zi buni aytib bermaydi). */
export function passedStatus(booking: Pick<Booking, "events">, status: BookingStatus): boolean {
  return booking.events.some((e) => e.to_status === status);
}

/**
 * Bron nega yopildi. `cancelled_by = SYSTEM` ikki xil bo'ladi: boshlanish kunida topshirish qayd etilmadi (avtomatik)
 * yoki "ijarachi kelmadi" nizosi bo'yicha admin qarori.
 */
export function closedBy(booking: Pick<Booking, "cancelled_by" | "events">): Viewer | "NOT_HANDED_OVER" | "ADMIN_DECISION" | null {
  if (booking.cancelled_by !== "SYSTEM") return booking.cancelled_by;
  return passedStatus(booking, "DISPUTED") ? "ADMIN_DECISION" : "NOT_HANDED_OVER";
}

// ============================================================ bekor qilish siyosati (TZ 9.5)

/** Backend chegarasi (bookings/schemas.py `Reason`). */
export const CANCEL_REASON = { min: 3, max: 500 } as const;

/**
 * Hali amal qiladigan pog'onalar: muddati o'tganlari ko'rsatilmaydi, lekin oxirgisi doim qoladi.
 * Backend ularni eng erta kundan boshlab beradi, shuning uchun birinchisi — bugungi kunga tegishlisi.
 */
export function visibleTiers(policy: readonly CancellationTier[], today: string): CancellationTier[] {
  const left = policy.filter((tier) => tier.last_day >= today);
  return left.length > 0 ? left : policy.slice(-1);
}

/** Pog'ona qaysi kunlarga to'g'ri keladi (ikkala chegara ham kiradi). `from: null` — hozirdan `to` gacha. */
export type PolicyRow = { from: string | null; to: string; startDay: boolean; refund_bps: number };

export function policyRows(policy: readonly CancellationTier[], today: string): PolicyRow[] {
  return visibleTiers(policy, today).map((tier, i, tiers) => ({
    from: i === 0 ? null : addDays(tiers[i - 1].last_day, 1),
    to: tier.last_day,
    startDay: tier.days_before === 0,
    refund_bps: tier.refund_bps,
  }));
}

/** 10000 → "100%", 1250 → "12,5%" (o'zbek va rus tillarida kasr vergul bilan yoziladi). */
export function formatBps(bps: number): string {
  return `${String(bps / 100).replace(".", ",")}%`;
}

/** Holat rangi: kutish — sariq, muvaffaqiyat — yashil, yopilgan — kulrang, muammo — qizil. */
export function statusTone(status: BookingStatus): "wait" | "ok" | "closed" | "problem" {
  switch (status) {
    case "PENDING_HOST":
    case "HOST_APPROVED":
    case "AWAITING_PAYMENT":
    case "RETURN_PENDING":
    case "REFUND_PENDING":
      return "wait";
    case "PAID":
    case "READY_FOR_HANDOVER":
    case "ACTIVE":
    case "COMPLETED":
      return "ok";
    case "DISPUTED":
    case "PAYMENT_FAILED":
      return "problem";
    default:
      return "closed";
  }
}

/**
 * Payme to'lov sahifasiga faqat haqiqiy Payme manziliga yo'naltiramiz.
 * Backend buzilgan yoki soxtalashtirilgan bo'lsa ham, foydalanuvchi begona saytga (fishing) ketmaydi.
 */
export function isPaymeCheckoutUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && (url.hostname === "checkout.paycom.uz" || url.hostname === "checkout.test.paycom.uz");
  } catch {
    return false;
  }
}
