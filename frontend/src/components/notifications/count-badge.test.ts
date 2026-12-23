import { describe, expect, it } from "vitest";
import { badgeText, withCount } from "./count-badge";

describe("withCount", () => {
  it("tugma nomida nishondagi bilan bir xil raqam (WCAG 2.5.3)", () => {
    expect(withCount("Xabarlar", 0)).toBe("Xabarlar");
    expect(withCount("Xabarlar", 3)).toBe("Xabarlar: 3");
    expect(withCount("Xabarlar", 150)).toBe(`Xabarlar: ${badgeText(150)}`);
    expect(badgeText(150)).toBe("99+");
  });
});
