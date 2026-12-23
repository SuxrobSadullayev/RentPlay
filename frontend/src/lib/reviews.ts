import type { components } from "@/lib/api/schema";

/**
 * Sharhlar (TZ 14). Qoidalar backend'da (`reviews/service.py`), bu yerda faqat ularning ko'zgusi:
 * - faqat COMPLETED bron, uning ishtirokchisi, yakunlangandan keyin 14 kun ichida, bir marta;
 * - ikki tomonlama yopiq: sharh ikkala tomon yozganda yoki muddat tugaganda ochiladi
 *   (shunda birinchi yozgan odam ikkinchisining bahosiga "javob" sifatida yozmaydi);
 * - e'lon reytingi = ijarachilarning ochilgan sharhlari o'rtachasi.
 */
export type Review = components["schemas"]["ReviewOut"];
export type BookingReviews = components["schemas"]["BookingReviewsOut"];
export type ReviewsPage = components["schemas"]["ReviewsPage"];
export type Party = components["schemas"]["Party"];

export const REVIEW_LIMITS = { commentMin: 3, commentMax: 1000, pageSize: 10 };

export const reviewKeys = {
  booking: (bookingId: string) => ["booking", bookingId, "reviews"] as const,
  user: (userId: string, role: Party) => ["user-reviews", userId, role] as const,
  listing: (listingId: string) => ["listing-reviews", listingId] as const,
};

export type ReviewProblem = "rating" | "commentShort" | "commentLong" | null;

/** Backend: reyting 1–5 (butun), izoh ixtiyoriy, lekin yozilsa 3–1000 belgi (bo'sh joylar kesiladi). */
export function reviewProblem(rating: number | null, comment: string): ReviewProblem {
  if (rating === null || !Number.isInteger(rating) || rating < 1 || rating > 5) return "rating";
  const text = comment.trim();
  if (text.length > 0 && text.length < REVIEW_LIMITS.commentMin) return "commentShort";
  if (text.length > REVIEW_LIMITS.commentMax) return "commentLong";
  return null;
}

/** So'rov tanasi: bo'sh izoh yuborilmaydi (backend `null` kutadi, "" emas). */
export function reviewPayload(bookingId: string, rating: number, comment: string) {
  const text = comment.trim();
  return { booking_id: bookingId, rating, comment: text ? text : null };
}

/**
 * Bron sahifasidagi sharh bloki qaysi holatda:
 * - write   — yozish mumkin (hali yozmaganman, muddat tugamagan);
 * - waiting — men yozdim, sharhim hali yopiq (boshqa tomon yozmagan, muddat tugamagan);
 * - done    — sharhlar ochilgan (yoki men yozganman va muddat tugagan);
 * - missed  — yozmadim va muddat tugadi;
 * - none    — bron yakunlanmagan, sharh bloki ko'rinmaydi.
 */
export type ReviewStage = "write" | "waiting" | "done" | "missed" | "none";

export function reviewStage(data: BookingReviews | undefined): ReviewStage {
  if (!data || !data.review_deadline) return "none";
  if (data.can_review) return "write";
  if (data.mine) return data.mine.published ? "done" : "waiting";
  return data.theirs ? "done" : "missed";
}

/** O'rtacha reyting "4.8" ko'rinishida (backend 2 xonagacha yaxlitlaydi). */
export function formatRating(average: number | null | undefined): string | null {
  return average == null ? null : average.toFixed(1);
}
