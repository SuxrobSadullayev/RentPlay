import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safe-redirect";

describe("safeNextPath", () => {
  it("ichki yo'lni o'tkazadi", () => {
    expect(safeNextPath("/uz/account?tab=1", "/uz")).toBe("/uz/account?tab=1");
  });

  it("tashqi manzillarni rad etadi", () => {
    for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "javascript:alert(1)", "evil.com"]) {
      expect(safeNextPath(bad, "/uz")).toBe("/uz");
    }
  });

  it("bo'sh qiymatda fallback", () => {
    expect(safeNextPath(null, "/ru")).toBe("/ru");
    expect(safeNextPath("", "/ru")).toBe("/ru");
  });
});
