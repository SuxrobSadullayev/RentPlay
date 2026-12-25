import { describe, expect, it } from "vitest";
import {
  bookingActions,
  closedBy,
  formatBps,
  isPaymeCheckoutUrl,
  policyRows,
  statusTone,
  visibleTiers,
  type Booking,
  type BookingStatus,
  type CancellationTier,
} from "./bookings";

describe("bookingActions", () => {
  it("host javob kutilayotganda: host tasdiqlaydi/rad etadi, ikkalasi bekor qila oladi", () => {
    expect(bookingActions("PENDING_HOST", "HOST")).toEqual({ approve: true, reject: true, pay: false, cancel: true });
    expect(bookingActions("PENDING_HOST", "RENTER")).toEqual({ approve: false, reject: false, pay: false, cancel: true });
  });
  it("tasdiqlangandan keyin faqat ijarachi to'laydi", () => {
    expect(bookingActions("HOST_APPROVED", "RENTER").pay).toBe(true);
    expect(bookingActions("AWAITING_PAYMENT", "RENTER").pay).toBe(true);
    expect(bookingActions("HOST_APPROVED", "HOST").pay).toBe(false);
  });
  it("to'langan bronni ikkala tomon ham bekor qila oladi, konsol topshirilgandan keyin — hech kim", () => {
    expect(bookingActions("PAID", "RENTER")).toEqual({ approve: false, reject: false, pay: false, cancel: true });
    expect(bookingActions("PAID", "HOST")).toEqual({ approve: false, reject: false, pay: false, cancel: true });
    for (const s of ["READY_FOR_HANDOVER", "ACTIVE", "RETURN_PENDING", "COMPLETED", "DISPUTED", "REFUND_PENDING", "REFUNDED", "CANCELLED"] as const) {
      expect(bookingActions(s, "RENTER").cancel).toBe(false);
      expect(bookingActions(s, "HOST").cancel).toBe(false);
    }
  });
});

describe("closedBy", () => {
  const booking = (cancelled_by: Booking["cancelled_by"], ...statuses: BookingStatus[]): Pick<Booking, "cancelled_by" | "events"> => ({
    cancelled_by,
    events: statuses.map((to_status) => ({ from_status: null, to_status, actor: "SYSTEM", note: null, created_at: "2026-12-25T00:00:00Z" })),
  });
  it("tomon bekor qilgan yoki hech kim", () => {
    expect(closedBy(booking("RENTER", "PAID", "REFUND_PENDING"))).toBe("RENTER");
    expect(closedBy(booking("HOST", "PAID", "REFUND_PENDING"))).toBe("HOST");
    expect(closedBy(booking(null, "PAID"))).toBeNull();
  });
  it("tizim: nizo bo'lgan bo'lsa — admin qarori, aks holda topshirilmagan", () => {
    expect(closedBy(booking("SYSTEM", "PAID", "REFUND_PENDING"))).toBe("NOT_HANDED_OVER");
    expect(closedBy(booking("SYSTEM", "PAID", "DISPUTED", "CANCELLED"))).toBe("ADMIN_DECISION");
  });
});

describe("bekor qilish siyosati", () => {
  // Boshlanish kuni — 22-dekabr.
  const policy: CancellationTier[] = [
    { days_before: 2, refund_bps: 10_000, last_day: "2026-12-20" },
    { days_before: 1, refund_bps: 5_000, last_day: "2026-12-21" },
    { days_before: 0, refund_bps: 0, last_day: "2026-12-22" },
  ];

  it("muddati o'tgan pog'onalar yashiriladi, birinchisi — bugun amal qiladigani", () => {
    expect(visibleTiers(policy, "2026-12-01")).toEqual(policy);
    expect(visibleTiers(policy, "2026-12-20")).toEqual(policy); // oxirgi kun ham kiradi
    expect(visibleTiers(policy, "2026-12-21")).toEqual(policy.slice(1));
    expect(visibleTiers(policy, "2026-12-22")).toEqual(policy.slice(2));
  });
  it("hammasi o'tib ketgan bo'lsa ham oxirgisi qoladi", () => {
    expect(visibleTiers(policy, "2026-12-23")).toEqual(policy.slice(2));
    expect(visibleTiers([], "2026-12-23")).toEqual([]);
  });
  it("har pog'ona o'z kunlari bilan: birinchisi hozirdan, keyingilari oldingisidan keyingi kundan", () => {
    expect(policyRows(policy, "2026-12-01")).toEqual([
      { from: null, to: "2026-12-20", startDay: false, refund_bps: 10_000 },
      { from: "2026-12-21", to: "2026-12-21", startDay: false, refund_bps: 5_000 },
      { from: "2026-12-22", to: "2026-12-22", startDay: true, refund_bps: 0 },
    ]);
    expect(policyRows(policy, "2026-12-21")[0]).toEqual({ from: null, to: "2026-12-21", startDay: false, refund_bps: 5_000 });
  });
  it("boshqa sozlama: ikki pog'ona orasida bir necha kun, oy chegarasida", () => {
    const other: CancellationTier[] = [
      { days_before: 7, refund_bps: 10_000, last_day: "2026-12-29" },
      { days_before: 0, refund_bps: 2_500, last_day: "2027-01-05" },
    ];
    expect(policyRows(other, "2026-12-01")[1]).toEqual({ from: "2026-12-30", to: "2027-01-05", startDay: true, refund_bps: 2_500 });
  });
  it("foiz basis point'dan", () => {
    expect([10_000, 5_000, 0, 1_250, 3_333].map(formatBps)).toEqual(["100%", "50%", "0%", "12,5%", "33,33%"]);
  });
});

describe("isPaymeCheckoutUrl", () => {
  it("faqat https Payme domenlari", () => {
    expect(isPaymeCheckoutUrl("https://checkout.paycom.uz/bT0x")).toBe(true);
    expect(isPaymeCheckoutUrl("https://checkout.test.paycom.uz/bT0x")).toBe(true);
    expect(isPaymeCheckoutUrl("http://checkout.paycom.uz/x")).toBe(false);
    expect(isPaymeCheckoutUrl("https://checkout.paycom.uz.evil.com/x")).toBe(false);
    expect(isPaymeCheckoutUrl("javascript:alert(1)")).toBe(false);
    expect(isPaymeCheckoutUrl("not a url")).toBe(false);
  });
});

describe("statusTone", () => {
  it("guruhlar", () => {
    expect(statusTone("PENDING_HOST")).toBe("wait");
    expect(statusTone("PAID")).toBe("ok");
    expect(statusTone("DISPUTED")).toBe("problem");
    expect(statusTone("EXPIRED")).toBe("closed");
  });
});
