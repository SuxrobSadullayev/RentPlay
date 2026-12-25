import type { components } from "@/lib/api/schema";
import { todayInTashkent } from "@/lib/dates";

export type Earnings = components["schemas"]["EarningsOut"];
export type Earning = components["schemas"]["EarningOut"];
export type PayoutState = components["schemas"]["PayoutState"];
export type Payout = components["schemas"]["PayoutOut"];
export type AdminPayout = components["schemas"]["AdminPayoutOut"];
export type DueHost = components["schemas"]["DueHostOut"];
export type DueDetail = components["schemas"]["DueDetailOut"];
export type PayoutCard = components["schemas"]["PayoutCardOut"];

/** Holat rangi (admin-ui `TONE` kalitlari). */
export const STATE_TONE: Record<PayoutState, "wait" | "info" | "ok" | "closed"> = { UPCOMING: "closed", WAITING: "wait", READY: "info", PAID: "ok" };

export function cardDigits(raw: string): string {
  return raw.replace(/[\s-]/g, "");
}

/** Backend `PayoutCardIn` bilan bir xil: 16 raqam, egasi 3–100 belgi. */
export function cardProblems(form: { number: string; holder: string }): { number?: true; holder?: true } {
  const holder = form.holder.trim().length;
  return {
    ...(!/^[0-9]{16}$/.test(cardDigits(form.number)) && { number: true as const }),
    ...((holder < 3 || holder > 100) && { holder: true as const }),
  };
}

/** "8600123412345678" → "8600 1234 1234 5678": admin raqamni ko'chirayotganda adashmasin. */
export function groupCard(number: string): string {
  return number.replace(/(\d{4})(?=\d)/g, "$1 ");
}

/** Backend `PayoutIn` chegaralari: o'tkazma raqami 3–100 belgi, sana kelajakda emas. */
export function payoutProblems(form: { reference: string; paidOn: string }, today: string = todayInTashkent()): { reference?: true; paidOn?: true } {
  const length = form.reference.trim().length;
  return {
    ...((length < 3 || length > 100) && { reference: true as const }),
    ...((!/^\d{4}-\d{2}-\d{2}$/.test(form.paidOn) || form.paidOn > today) && { paidOn: true as const }),
  };
}
