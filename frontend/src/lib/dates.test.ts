import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime } from "./dates";

describe("sanalar (Toshkent vaqti)", () => {
  it("o'zbekcha oy nomi bilan", () => {
    expect(formatDate("2026-12-22T10:11:20Z", "uz")).toBe("22-dekabr, 2026");
    expect(formatDateTime("2026-12-22T10:11:20Z", "uz")).toBe("22-dekabr, 2026, 15:11");
  });

  it("UTC kechasi Toshkentda ertasi kun", () => {
    // 2026-12-31 20:30 UTC = 2027-01-01 01:30 Toshkent
    expect(formatDate("2026-12-31T20:30:00Z", "uz")).toBe("1-yanvar, 2027");
  });

  it("ruscha Intl orqali", () => {
    expect(formatDate("2026-12-22T10:11:20Z", "ru")).toContain("декабря 2026");
  });
});
