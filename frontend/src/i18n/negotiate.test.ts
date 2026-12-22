import { describe, expect, it } from "vitest";
import { negotiateLocale } from "./negotiate";

describe("negotiateLocale", () => {
  it("sarlavha bo'lmasa o'zbekcha", () => {
    expect(negotiateLocale(null)).toBe("uz");
    expect(negotiateLocale("")).toBe("uz");
  });

  it("mintaqa qismini e'tiborsiz qoldiradi", () => {
    expect(negotiateLocale("ru-RU,ru;q=0.9")).toBe("ru");
  });

  it("q bo'yicha saralaydi", () => {
    expect(negotiateLocale("ru;q=0.5,uz;q=0.8")).toBe("uz");
  });

  it("qo'llab-quvvatlanmagan tillarni o'tkazib yuboradi", () => {
    expect(negotiateLocale("en-US,en;q=0.9,ru;q=0.7")).toBe("ru");
    expect(negotiateLocale("de,fr")).toBe("uz");
  });

  it("q=0 tilni rad etadi", () => {
    expect(negotiateLocale("ru;q=0")).toBe("uz");
  });
});
