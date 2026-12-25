import { describe, expect, it } from "vitest";
import {
  blockPayload,
  boolParam,
  moderationActions,
  reasonProblem,
  listQuery,
  normalizeUserQuery,
  oneOf,
  pageCount,
  pageParam,
  rangeDates,
  roleActions,
  statusBlockReason,
  USER_STATUSES,
  isUuid,
  dateParam,
  canMarkRefunded,
  disputeStatuses,
  bookingOutcomes,
  disputeActions,
  resolveProblems,
  resolvePayload,
  type ResolveForm,
  isOwnCase,
} from "./admin";

const admin = { id: "a", roles: ["RENTER", "ADMIN"] };
const superAdmin = { id: "s", roles: ["SUPER_ADMIN"] };
const renter = { id: "r", roles: ["RENTER"], is_active: true };

describe("statusBlockReason (admin/service.py change_status bilan bir xil)", () => {
  it("o'zini, super adminni va (oddiy admin uchun) boshqa adminni boshqarib bo'lmaydi", () => {
    expect(statusBlockReason(admin, admin)).toBe("self");
    expect(statusBlockReason(admin, superAdmin)).toBe("superAdmin");
    expect(statusBlockReason(superAdmin, superAdmin)).toBe("self");
    expect(statusBlockReason(admin, { id: "a2", roles: ["ADMIN"] })).toBe("staff");
  });
  it("super admin adminni, admin oddiy foydalanuvchini boshqaradi", () => {
    expect(statusBlockReason(superAdmin, { id: "a2", roles: ["ADMIN"] })).toBeNull();
    expect(statusBlockReason(admin, renter)).toBeNull();
  });
});

describe("roleActions", () => {
  it("faqat super admin, o'ziga va super adminga emas", () => {
    expect(roleActions(admin, renter)).toEqual({ grant: false, revoke: false });
    expect(roleActions(superAdmin, { ...superAdmin, is_active: true })).toEqual({ grant: false, revoke: false });
    expect(roleActions(superAdmin, { id: "s2", roles: ["SUPER_ADMIN"], is_active: true })).toEqual({ grant: false, revoke: false });
  });
  it("berish — faol foydalanuvchiga; olish — admin bo'lsa", () => {
    expect(roleActions(superAdmin, renter)).toEqual({ grant: true, revoke: false });
    expect(roleActions(superAdmin, { ...renter, is_active: false })).toEqual({ grant: false, revoke: false });
    expect(roleActions(superAdmin, { id: "a2", roles: ["ADMIN"], is_active: false })).toEqual({ grant: false, revoke: true });
  });
});

describe("blockPayload", () => {
  const now = new Date("2026-12-23T10:00:00Z");
  it("sabab majburiy va 500 belgidan oshmaydi", () => {
    expect(blockPayload("   ", 7, now)).toEqual({ ok: false, problem: "reasonRequired" });
    expect(blockPayload("x".repeat(501), 7, now)).toEqual({ ok: false, problem: "reasonTooLong" });
  });
  it("muddat hozirdan N kun; null — muddatsiz", () => {
    expect(blockPayload(" spam ", 7, now)).toEqual({
      ok: true,
      body: { status: "BLOCKED", reason: "spam", blocked_until: "2026-12-30T10:00:00.000Z" },
    });
    expect(blockPayload("firibgarlik", null, now)).toEqual({
      ok: true,
      body: { status: "BLOCKED", reason: "firibgarlik", blocked_until: null },
    });
  });
});

describe("normalizeUserQuery", () => {
  it("telefonga o'xshasa — faqat raqamlar, aks holda matn o'zi", () => {
    expect(normalizeUserQuery(" 90 111-00-03 ")).toBe("901110003");
    expect(normalizeUserQuery("+998 (90) 111")).toBe("99890111");
    expect(normalizeUserQuery("Aziz")).toBe("Aziz");
    expect(normalizeUserQuery("12")).toBe("12");
  });
});

describe("rangeDates", () => {
  it("Toshkent kunlari bo'yicha, ikkala chegara kiradi", () => {
    expect(rangeDates("all", "2026-12-23")).toEqual({});
    expect(rangeDates("today", "2026-12-23")).toEqual({ date_from: "2026-12-23", date_to: "2026-12-23" });
    expect(rangeDates("week", "2026-12-23")).toEqual({ date_from: "2026-12-17", date_to: "2026-12-23" });
    expect(rangeDates("month", "2027-01-10")).toEqual({ date_from: "2026-12-12", date_to: "2027-01-10" });
  });
});

describe("sahifalash va URL", () => {
  it("pageParam yaroqsizini 1 ga aylantiradi", () => {
    expect(pageParam("3")).toBe(3);
    expect(pageParam(null)).toBe(1);
    expect(pageParam("0")).toBe(1);
    expect(pageParam("2.5")).toBe(1);
    expect(pageParam("abc")).toBe(1);
  });
  it("pageCount kamida 1", () => {
    expect(pageCount(0)).toBe(1);
    expect(pageCount(41, 20)).toBe(3);
  });
  it("listQuery bo'sh qiymatlarni tashlaydi va offset hisoblaydi", () => {
    expect(listQuery({ q: "aziz", status: undefined, role: "" }, 3, 20)).toBe("q=aziz&limit=20&offset=40");
  });
  it("oneOf faqat ruxsat etilgan qiymat", () => {
    expect(oneOf(USER_STATUSES, "BLOCKED")).toBe("BLOCKED");
    expect(oneOf(USER_STATUSES, "HACKED")).toBeUndefined();
    expect(oneOf(USER_STATUSES, null)).toBeUndefined();
  });
});

describe("moderationActions (listings/service.py bilan bir xil)", () => {
  it("navbatdagini tasdiqlash/rad etish, faolini yashirish, yashiringanini qaytarish", () => {
    expect(moderationActions("PENDING_MODERATION")).toEqual({ approve: true, reject: true, hide: false, unhide: false });
    expect(moderationActions("ACTIVE")).toEqual({ approve: false, reject: false, hide: true, unhide: false });
    expect(moderationActions("PAUSED")).toEqual({ approve: false, reject: false, hide: true, unhide: false });
    expect(moderationActions("HIDDEN")).toEqual({ approve: false, reject: false, hide: false, unhide: true });
    for (const s of ["DRAFT", "REJECTED", "ARCHIVED"] as const) {
      expect(moderationActions(s)).toEqual({ approve: false, reject: false, hide: false, unhide: false });
    }
  });
});

describe("reasonProblem", () => {
  it("backend chegaralari: probellar hisoblanmaydi", () => {
    expect(reasonProblem("  abcd  ", "listing")).toBe("short");
    expect(reasonProblem("abcde", "listing")).toBeNull();
    expect(reasonProblem("abc", "review")).toBeNull();
    expect(reasonProblem("x".repeat(301), "chatRead")).toBe("long");
    expect(reasonProblem("x".repeat(500), "report")).toBeNull();
  });
});

describe("boolParam", () => {
  it("faqat true/false", () => {
    expect(boolParam("true")).toBe("true");
    expect(boolParam("false")).toBe("false");
    expect(boolParam("1")).toBeUndefined();
    expect(boolParam(null)).toBeUndefined();
  });
});

describe("isUuid", () => {
  it("faqat to'g'ri UUID'ni qabul qiladi", () => {
    expect(isUuid("3cdd207a-514c-45c7-9239-2e2d183139fc")).toBe(true);
    expect(isUuid("3CDD207A-514C-45C7-9239-2E2D183139FC")).toBe(true);
    expect(isUuid("3cdd207a-514c-45c7-9239-2e2d183139f")).toBe(false);
    expect(isUuid("../admin")).toBe(false);
    expect(isUuid(null)).toBe(false);
    expect(isUuid(undefined)).toBe(false);
  });
});

describe("dateParam", () => {
  it("faqat haqiqiy YYYY-MM-DD", () => {
    expect(dateParam("2026-12-01")).toBe("2026-12-01");
    expect(dateParam("2026-13-45")).toBeUndefined();
    expect(dateParam("01.12.2026")).toBeUndefined();
    expect(dateParam(null)).toBeUndefined();
  });
});

describe("bronlar va nizolar", () => {
  it("qo'lda qaytarish faqat REFUND_PENDING'da", () => {
    expect(canMarkRefunded("REFUND_PENDING")).toBe(true);
    expect(canMarkRefunded("PAID")).toBe(false);
    expect(canMarkRefunded("REFUNDED")).toBe(false);
  });

  it("filtr → backend holatlari", () => {
    expect(disputeStatuses("active")).toEqual(["OPEN", "UNDER_REVIEW"]);
    expect(disputeStatuses("RESOLVED")).toEqual(["RESOLVED"]);
    expect(disputeStatuses("all")).toEqual([]);
  });

  it("olish va hal qilish: OPEN — istalgan admin, UNDER_REVIEW — faqat olgan admin", () => {
    expect(disputeActions({ status: "OPEN", assigned_admin_id: null }, "a")).toEqual({ take: true, resolve: false, otherAdmin: false });
    expect(disputeActions({ status: "UNDER_REVIEW", assigned_admin_id: "a" }, "a")).toEqual({ take: false, resolve: true, otherAdmin: false });
    expect(disputeActions({ status: "UNDER_REVIEW", assigned_admin_id: "b" }, "a")).toEqual({ take: false, resolve: false, otherAdmin: true });
    expect(disputeActions({ status: "RESOLVED", assigned_admin_id: "a" }, "a")).toEqual({ take: false, resolve: false, otherAdmin: false });
  });

  const base: ResolveForm = {
    resolution: "HOST_FAVOR",
    outcome: "COMPLETED",
    refundPartial: false,
    refund: "",
    depositDecision: "",
    awarded: "",
    decision: "Rasmlar zararni tasdiqlaydi",
  };
  const noDeposit = { depositDisputed: false, depositAmount: 0, totalAmount: 30_000_000 };

  it("qaror matni va natija majburiy", () => {
    expect(resolveProblems(base, noDeposit)).toEqual({});
    expect(resolveProblems({ ...base, resolution: "", decision: "qisqa" }, noDeposit)).toEqual({ resolution: "required", decision: "short" });
    expect(resolveProblems({ ...base, decision: "x".repeat(2001) }, noDeposit)).toEqual({ decision: "long" });
    expect(resolveProblems({ ...base, outcome: "" }, noDeposit)).toEqual({ outcome: "required" });
  });

  it("bron yakuni nizo turiga bog'liq: \"kelmadi\"da ijara bo'lmagan — COMPLETED emas, CANCELLED", () => {
    expect(bookingOutcomes("RENTER_NO_SHOW")).toEqual(["CANCELLED", "REFUND_PENDING"]);
    for (const c of ["DAMAGE", "MISSING_ITEMS", "NOT_RETURNED", "NOT_AS_DESCRIBED", "OTHER"] as const) {
      expect(bookingOutcomes(c)).toEqual(["COMPLETED", "REFUND_PENDING"]);
    }
  });

  it("qisman qaytarish: 0 < summa ≤ to'langan summa (300 000 so'm)", () => {
    const partial: ResolveForm = { ...base, outcome: "REFUND_PENDING", refundPartial: true };
    for (const refund of ["", "0", "-5", "12.5", "300 001", "abc"]) {
      expect(resolveProblems({ ...partial, refund }, noDeposit)).toEqual({ refund: "range" });
    }
    expect(resolveProblems({ ...partial, refund: "150 000" }, noDeposit)).toEqual({});
    expect(resolveProblems({ ...partial, refund: "300 000" }, noDeposit)).toEqual({});
    // To'liq qaytarish yoki boshqa yakun — summa maydoni tekshirilmaydi.
    expect(resolveProblems({ ...partial, refundPartial: false }, noDeposit)).toEqual({});
    expect(resolveProblems({ ...partial, outcome: "CANCELLED" }, noDeposit)).toEqual({});
  });

  it("payload: refund_amount faqat qisman qaytarishda", () => {
    const refund: ResolveForm = { ...base, outcome: "REFUND_PENDING", refund: "150 000" };
    expect(resolvePayload({ ...refund, refundPartial: true }, false)).toMatchObject({ booking_outcome: "REFUND_PENDING", refund_amount: 15_000_000 });
    expect(resolvePayload(refund, false)).not.toHaveProperty("refund_amount");
    expect(resolvePayload({ ...refund, refundPartial: true, outcome: "CANCELLED" }, false)).not.toHaveProperty("refund_amount");
  });

  it("depozit nizoda bo'lsa: qaror majburiy, ushlab qolish 0 < summa ≤ depozit", () => {
    const disputed = { ...noDeposit, depositDisputed: true, depositAmount: 50_000_000 }; // 500 000 so'm
    expect(resolveProblems(base, disputed)).toEqual({ depositDecision: "required" });
    expect(resolveProblems({ ...base, depositDecision: "RETURN" }, disputed)).toEqual({});
    expect(resolveProblems({ ...base, depositDecision: "CLAIM", awarded: "" }, disputed)).toEqual({ awarded: "range" });
    expect(resolveProblems({ ...base, depositDecision: "CLAIM", awarded: "0" }, disputed)).toEqual({ awarded: "range" });
    expect(resolveProblems({ ...base, depositDecision: "CLAIM", awarded: "500 001" }, disputed)).toEqual({ awarded: "range" });
    expect(resolveProblems({ ...base, depositDecision: "CLAIM", awarded: "12.5" }, disputed)).toEqual({ awarded: "range" });
    expect(resolveProblems({ ...base, depositDecision: "CLAIM", awarded: "500 000" }, disputed)).toEqual({});
  });

  it("payload: depozit maydonlari faqat kerak bo'lganda, summa tiyinda", () => {
    expect(resolvePayload({ ...base, depositDecision: "CLAIM", awarded: "300 000" }, false)).toEqual({
      resolution: "HOST_FAVOR",
      decision: "Rasmlar zararni tasdiqlaydi",
      booking_outcome: "COMPLETED",
    });
    expect(resolvePayload({ ...base, depositDecision: "CLAIM", awarded: "300 000" }, true)).toMatchObject({
      deposit_decision: "CLAIM",
      awarded_amount: 30_000_000,
    });
    expect(resolvePayload({ ...base, depositDecision: "RETURN", awarded: "1" }, true)).not.toHaveProperty("awarded_amount");
  });
});

describe("isOwnCase", () => {
  it("admin ishtirokchi bo'lsa — o'z ishi", () => {
    expect(isOwnCase("a", "b", "a")).toBe(true);
    expect(isOwnCase("a", "b", null, undefined)).toBe(false);
    expect(isOwnCase("a")).toBe(false);
  });
});
