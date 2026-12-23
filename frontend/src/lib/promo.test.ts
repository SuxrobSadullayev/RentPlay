import { describe, expect, it } from "vitest";
import { buildPromoSlides, nextIndex, promoHref, type ModelSummary } from "./promo";

const row = (console_model: ModelSummary["console_model"], listings_count: number, min_daily_price: number): ModelSummary => ({
  console_model, listings_count, min_daily_price,
});

describe("buildPromoSlides", () => {
  it("oilalar bo'yicha qo'shadi: soni yig'indi, narx eng kichigi, faqat e'loni bor modellar", () => {
    const slides = buildPromoSlides([
      row("PS5", 2, 150_000_00), row("PS5_SLIM", 1, 120_000_00), row("PS5_PRO", 1, 250_000_00),
      row("PS4_PRO", 2, 90_000_00), row("PS4_SLIM", 1, 60_000_00),
    ]);
    expect(slides).toEqual([
      { id: "ps5", models: ["PS5", "PS5_SLIM"], count: 3, minPrice: 120_000_00 },
      { id: "ps5pro", models: ["PS5_PRO"], count: 1, minPrice: 250_000_00 },
      { id: "ps4", models: ["PS4_SLIM", "PS4_PRO"], count: 3, minPrice: 60_000_00 },
      { id: "host" },
    ]);
  });

  it("e'loni yo'q oila uchun slayd yo'q; ma'lumot bo'lmasa — faqat host slaydi", () => {
    expect(buildPromoSlides([row("PS4", 1, 50_000_00)]).map((s) => s.id)).toEqual(["ps4", "host"]);
    expect(buildPromoSlides([row("PS5", 0, 100_000_00)]).map((s) => s.id)).toEqual(["host"]);
    expect(buildPromoSlides([])).toEqual([{ id: "host" }]);
  });
});

describe("promoHref", () => {
  it("katalog filtri yoki host sahifasi", () => {
    expect(promoHref({ id: "ps5", models: ["PS5", "PS5_SLIM"], count: 3, minPrice: 1 })).toBe("/catalog?console_model=PS5&console_model=PS5_SLIM");
    expect(promoHref({ id: "host" })).toBe("/host");
  });
});

describe("nextIndex", () => {
  it("aylanadi", () => {
    expect(nextIndex(0, 4, 1)).toBe(1);
    expect(nextIndex(3, 4, 1)).toBe(0);
    expect(nextIndex(0, 4, -1)).toBe(3);
    expect(nextIndex(2, 1, 1)).toBe(0);
    expect(nextIndex(0, 0, 1)).toBe(0);
  });
});
