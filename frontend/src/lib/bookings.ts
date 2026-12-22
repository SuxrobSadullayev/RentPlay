import type { components } from "@/lib/api/schema";

export type Booking = components["schemas"]["BookingOut"];
export type BookingStatus = components["schemas"]["BookingStatus"];
export type Quote = components["schemas"]["QuoteOut"];
export type Fulfillment = components["schemas"]["Fulfillment"];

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
 */
export function bookingActions(status: BookingStatus, viewer: Viewer) {
  const beforePayment = status === "PENDING_HOST" || status === "HOST_APPROVED" || status === "AWAITING_PAYMENT";
  return {
    approve: viewer === "HOST" && status === "PENDING_HOST",
    reject: viewer === "HOST" && status === "PENDING_HOST",
    pay: viewer === "RENTER" && (status === "HOST_APPROVED" || status === "AWAITING_PAYMENT"),
    cancel: beforePayment,
  };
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
