import { describe, expect, it } from "vitest";
import { formatUZS, sumToTiyin, tiyinToSum } from "./format";

describe("pul formatlash", () => {
  it("tiyinni so'mga aylantiradi", () => {
    expect(tiyinToSum(15_000_000)).toBe(150_000);
    expect(tiyinToSum(199)).toBe(1);
  });

  it("so'mni tiyinga aylantiradi", () => {
    expect(sumToTiyin(150_000)).toBe(15_000_000);
  });

  it("minglarni bo'sh joy bilan ajratadi va valyutani qo'shadi", () => {
    expect(formatUZS(1_250_000_000, "uz")).toBe("12 500 000 so'm");
    expect(formatUZS(1_250_000_000, "ru")).toBe("12 500 000 сум");
    expect(formatUZS(0, "uz")).toBe("0 so'm");
  });
});
