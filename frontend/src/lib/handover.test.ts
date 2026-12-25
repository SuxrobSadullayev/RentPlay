import { describe, expect, it } from "vitest";
import type { Booking, BookingStatus } from "./bookings";
import { claimAllowed, disputeCategories, disputeTextProblem, handoverActions, hasHandoverRecords, kitDifferences, kitFormData, onlyNoShow, validateKitForm, type KitForm } from "./handover";

const photo = (type = "image/jpeg", size = 1000) => new File([new Uint8Array(size)], "p.jpg", { type });
const form = (over: Partial<KitForm> = {}): KitForm => ({
  controllers_count: 2,
  has_hdmi_cable: true,
  has_power_cable: true,
  has_charging_cable: false,
  condition_note: "  tirnalish yo'q  ",
  photos: [photo(), photo()],
  ...over,
});

describe("handoverActions", () => {
  it("host faqat ijara boshlanishidan bir kun oldin topshira oladi", () => {
    expect(handoverActions("PAID", "HOST", "2026-12-25", "2026-12-23")).toMatchObject({ handOver: false, handOverFrom: "2026-12-24" });
    expect(handoverActions("PAID", "HOST", "2026-12-25", "2026-12-24")).toMatchObject({ handOver: true, handOverFrom: null });
    expect(handoverActions("PAID", "RENTER", "2026-12-25", "2026-12-24")).toMatchObject({ handOver: false, handOverFrom: null });
  });
  it("har bir qadamni faqat tegishli tomon bajaradi", () => {
    expect(handoverActions("READY_FOR_HANDOVER", "RENTER", "2026-12-25", "2026-12-25").confirmStart).toBe(true);
    expect(handoverActions("READY_FOR_HANDOVER", "HOST", "2026-12-25", "2026-12-25").confirmStart).toBe(false);
    expect(handoverActions("ACTIVE", "RENTER", "2026-12-25", "2026-12-26").returnConsole).toBe(true);
    expect(handoverActions("ACTIVE", "HOST", "2026-12-25", "2026-12-26").returnConsole).toBe(false);
    expect(handoverActions("RETURN_PENDING", "HOST", "2026-12-25", "2026-12-27").complete).toBe(true);
    expect(handoverActions("RETURN_PENDING", "RENTER", "2026-12-25", "2026-12-27").complete).toBe(false);
  });
});

describe("disputeCategories (backend OPEN_RULES)", () => {
  const dates = { start_date: "2026-12-23", end_date: "2026-12-25" };
  it("'ijarachi kelmadi' — faqat host, to'langan bronda, boshlanish kunidan", () => {
    expect(disputeCategories("PAID", "HOST", dates, "2026-12-22")).toEqual([]);
    expect(disputeCategories("PAID", "HOST", dates, "2026-12-23")).toEqual(["RENTER_NO_SHOW"]);
    expect(disputeCategories("PAID", "RENTER", dates, "2026-12-23")).toEqual([]);
  });
  it("dalolatnomadan keyin ijarachi tasdiqlamasa, host qotib qolmaydi", () => {
    expect(disputeCategories("READY_FOR_HANDOVER", "HOST", dates, "2026-12-22")).toEqual(["OTHER"]);
    expect(disputeCategories("READY_FOR_HANDOVER", "HOST", dates, "2026-12-23")).toEqual(["RENTER_NO_SHOW", "OTHER"]);
    expect(disputeCategories("READY_FOR_HANDOVER", "HOST", dates, "2026-12-26")).toEqual(["RENTER_NO_SHOW", "NOT_RETURNED", "OTHER"]);
  });
  it("tur tanlash faqat to'langan bronda ko'rsatilmaydi", () => {
    expect(onlyNoShow(["RENTER_NO_SHOW"])).toBe(true);
    expect(onlyNoShow(["RENTER_NO_SHOW", "OTHER"])).toBe(false);
    expect(onlyNoShow([])).toBe(false);
  });
  it("'qaytarmayapti' faqat ijara tugagandan keyin", () => {
    expect(disputeCategories("ACTIVE", "HOST", dates, "2026-12-25")).toEqual(["OTHER"]);
    expect(disputeCategories("ACTIVE", "HOST", dates, "2026-12-26")).toEqual(["NOT_RETURNED", "OTHER"]);
  });
  it("qaytgan konsoldagi zarar — faqat host, RETURN_PENDING'da", () => {
    expect(disputeCategories("RETURN_PENDING", "HOST", dates, "2026-12-25")).toContain("DAMAGE");
    expect(disputeCategories("RETURN_PENDING", "RENTER", dates, "2026-12-25")).toEqual([]);
  });
  it("to'lovdan oldin va yakunlangandan keyin nizo yo'q", () => {
    for (const s of ["PENDING_HOST", "COMPLETED", "DISPUTED", "REFUND_PENDING", "CANCELLED"] as const) {
      expect(disputeCategories(s, "RENTER", dates, "2026-12-30")).toEqual([]);
      expect(disputeCategories(s, "HOST", dates, "2026-12-30")).toEqual([]);
    }
  });
});

describe("claimAllowed", () => {
  it("zarar summasi — faqat host, 'kelmadi' nizosida hech kim", () => {
    expect(claimAllowed("HOST", "DAMAGE")).toBe(true);
    expect(claimAllowed("RENTER", "NOT_AS_DESCRIBED")).toBe(false);
    expect(claimAllowed("HOST", "RENTER_NO_SHOW")).toBe(false);
  });
});

describe("hasHandoverRecords", () => {
  const history = (...statuses: BookingStatus[]): Pick<Booking, "events"> => ({
    events: statuses.map((to_status) => ({ from_status: null, to_status, actor: "SYSTEM", note: null, created_at: "2026-12-25T00:00:00Z" })),
  });
  it("faqat topshirilgan bronda; topshirishdan oldingi nizo va qaytarishda dalolatnoma yo'q", () => {
    expect(hasHandoverRecords(history("PAID", "READY_FOR_HANDOVER", "ACTIVE", "DISPUTED"))).toBe(true);
    expect(hasHandoverRecords(history("PAID", "DISPUTED", "REFUND_PENDING"))).toBe(false);
    expect(hasHandoverRecords(history("PAID", "REFUND_PENDING", "REFUNDED"))).toBe(false);
  });
});

describe("kitDifferences", () => {
  it("faqat farq qilgan maydonlar", () => {
    const listing = { controllers_count: 2, has_hdmi_cable: true, has_power_cable: true, has_charging_cable: true };
    expect(kitDifferences(listing, listing)).toEqual([]);
    expect(kitDifferences({ ...listing, controllers_count: 1, has_hdmi_cable: false }, listing)).toEqual([
      { field: "controllers_count", expected: 2, actual: 1 },
      { field: "has_hdmi_cable", expected: true, actual: false },
    ]);
  });
});

describe("validateKitForm", () => {
  it("to'g'ri forma — xato yo'q", () => {
    expect(validateKitForm(form())).toEqual({});
  });
  it("rasmlar soni, turi va hajmi backend chegaralarida", () => {
    expect(validateKitForm(form({ photos: [photo()] })).photos).toBe("photosFew");
    expect(validateKitForm(form({ photos: Array.from({ length: 9 }, () => photo()) })).photos).toBe("photosMany");
    expect(validateKitForm(form({ photos: [photo(), photo("image/gif")] })).photos).toBe("photoType");
    expect(validateKitForm(form({ photos: [photo(), photo("image/png", 11 * 1024 * 1024)] })).photos).toBe("photoSize");
  });
  it("joystiklar 0–8, holat izohi bo'sh joysiz kamida 3 belgi", () => {
    expect(validateKitForm(form({ controllers_count: 9 })).controllers_count).toBe("controllers");
    expect(validateKitForm(form({ controllers_count: -1 })).controllers_count).toBe("controllers");
    expect(validateKitForm(form({ condition_note: "  ok  " })).condition_note).toBe("noteShort");
    expect(validateKitForm(form({ condition_note: "x".repeat(1001) })).condition_note).toBe("noteLong");
  });
});

describe("kitFormData", () => {
  it("multipart: har bir rasm `photos` nomi bilan, izoh tozalangan, qo'shimcha maydonlar", () => {
    const data = kitFormData(form(), { deposit_received: true });
    expect(data.getAll("photos")).toHaveLength(2);
    expect(data.get("condition_note")).toBe("tirnalish yo'q");
    expect(data.get("controllers_count")).toBe("2");
    expect(data.get("has_charging_cable")).toBe("false");
    expect(data.get("deposit_received")).toBe("true");
  });
});

describe("disputeTextProblem", () => {
  it("bo'sh joylarsiz 10–2000 belgi", () => {
    expect(disputeTextProblem("   qisqa   ")).toBe("short");
    expect(disputeTextProblem("joystik ishlamay qoldi")).toBeNull();
    expect(disputeTextProblem("x".repeat(2001))).toBe("long");
  });
});
