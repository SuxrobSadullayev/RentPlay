import { describe, expect, it } from "vitest";
import { busyDaySet, rangeHasBusyDay } from "./busy-days";

describe("band kunlar", () => {
  const busy = busyDaySet([
    { start_date: "2026-12-30", end_date: "2027-01-02" },
    { start_date: "2027-01-10", end_date: "2027-01-10" },
  ]);
  it("oraliqlarni kunlarga yoyadi (yil chegarasida ham)", () => {
    expect([...busy]).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-10"]);
  });
  it("tanlangan oraliqda band kun borligini topadi", () => {
    expect(rangeHasBusyDay(busy, "2027-01-03", "2027-01-09")).toBe(false);
    expect(rangeHasBusyDay(busy, "2027-01-05", "2027-01-10")).toBe(true);
    expect(rangeHasBusyDay(busy, "2026-12-25", "2026-12-30")).toBe(true);
  });
});
