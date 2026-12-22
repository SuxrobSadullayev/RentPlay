import { describe, expect, it } from "vitest";
import { bookingActions, isPaymeCheckoutUrl, statusTone } from "./bookings";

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
  it("to'langandan keyin bekor qilish tugmasi yo'q (backend ham ruxsat bermaydi)", () => {
    for (const s of ["PAID", "ACTIVE", "COMPLETED", "CANCELLED"] as const) {
      expect(bookingActions(s, "RENTER").cancel).toBe(false);
    }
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
