import { describe, expect, it } from "vitest";
import { deadlineDay, formatDate, formatDateTime } from "./dates";

describe("sanalar (Toshkent vaqti)", () => {
  it("o'zbekcha oy nomi bilan", () => {
    expect(formatDate("2026-12-22T10:11:20Z", "uz")).toBe("22-dekabr, 2026");
    expect(formatDateTime("2026-12-22T10:11:20Z", "uz")).toBe("22-dekabr, 2026, 15:11");
  });

  it("UTC kechasi Toshkentda ertasi kun", () => {
    // 2026-12-31 20:30 UTC = 2027-01-01 01:30 Toshkent
    expect(formatDate("2026-12-31T20:30:00Z", "uz")).toBe("1-yanvar, 2027");
  });

  it("kun oxiri muddati (Toshkent 00:00) — oldingi kunniki", () => {
    // 2026-12-20 19:00 UTC = 2026-12-21 00:00 Toshkent, ya'ni 20-dekabr oxiri.
    expect(deadlineDay("2026-12-20T19:00:00Z")).toBe("2026-12-20");
    expect(deadlineDay("2026-12-20T19:00:01Z")).toBe("2026-12-21");
  });

  it("ruscha Intl orqali", () => {
    expect(formatDate("2026-12-22T10:11:20Z", "ru")).toContain("декабря 2026");
  });
});

describe("kalendar yordamchilari", () => {
  it("todayInTashkent: UTC 20:00 da Toshkentda ertangi kun", async () => {
    const { todayInTashkent } = await import("./dates");
    expect(todayInTashkent(new Date("2026-12-22T20:00:00Z"))).toBe("2026-12-23");
  });
  it("addDays va inclusiveDays oy/yil chegarasida", async () => {
    const { addDays, inclusiveDays } = await import("./dates");
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(inclusiveDays("2026-12-30", "2027-01-02")).toBe(4);
  });
  it("formatDay/formatMonth o'zbekcha", async () => {
    const { formatDay, formatMonth } = await import("./dates");
    expect(formatDay("2026-12-05", "uz")).toBe("5-dekabr");
    expect(formatMonth(2026, 12, "uz")).toBe("Dekabr 2026");
  });
});
