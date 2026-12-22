import { describe, expect, it } from "vitest";
import { activeFilterCount, catalogSearch, completeRange, parseCatalogParams, toApiQuery } from "./catalog-params";

const TODAY = "2026-12-22";
const CITY = "e6be670c-1111-4222-8333-944444444444";

describe("parseCatalogParams", () => {
  it("bo'sh URL — standart qiymatlar", () => {
    const f = parseCatalogParams({}, TODAY);
    expect(f).toMatchObject({ console_model: [], condition: [], delivery: false, pickup: false, sort: "newest", page: 1 });
    expect(activeFilterCount(f)).toBe(0);
  });

  it("noto'g'ri qiymatlarni tashlab yuboradi (backend 422 bermasligi uchun)", () => {
    const f = parseCatalogParams(
      {
        city_id: "not-a-uuid",
        console_model: ["PS5", "XBOX", "PS5"],
        condition: "BROKEN",
        min_price: "-5",
        max_price: "1e9",
        min_rating: "9",
        sort: "cheapest",
        page: "0",
      },
      TODAY,
    );
    expect(f.city_id).toBeUndefined();
    expect(f.console_model).toEqual(["PS5"]);
    expect(f.condition).toEqual([]);
    expect(f.min_price).toBeUndefined();
    expect(f.max_price).toBeUndefined();
    expect(f.min_rating).toBeUndefined();
    expect(f.sort).toBe("newest");
    expect(f.page).toBe(1);
  });

  it("tuman faqat shahar bilan birga", () => {
    expect(parseCatalogParams({ district_id: CITY }, TODAY).district_id).toBeUndefined();
    expect(parseCatalogParams({ city_id: CITY, district_id: CITY }, TODAY).district_id).toBe(CITY);
  });

  it("min > max bo'lsa almashtiradi", () => {
    const f = parseCatalogParams({ min_price: "200000", max_price: "50000" }, TODAY);
    expect([f.min_price, f.max_price]).toEqual([50000, 200000]);
  });

  it("sanalar: juftlik, bugundan, 90 kundan qisqa, haqiqiy sana", () => {
    expect(parseCatalogParams({ start_date: "2026-12-25", end_date: "2026-12-27" }, TODAY).start_date).toBe("2026-12-25");
    expect(parseCatalogParams({ start_date: "2026-12-25" }, TODAY).start_date).toBeUndefined();
    expect(parseCatalogParams({ start_date: "2026-12-20", end_date: "2026-12-27" }, TODAY).start_date).toBeUndefined();
    expect(parseCatalogParams({ start_date: "2026-12-27", end_date: "2026-12-25" }, TODAY).start_date).toBeUndefined();
    expect(parseCatalogParams({ start_date: "2026-12-22", end_date: "2027-03-22" }, TODAY).start_date).toBeUndefined();
    expect(parseCatalogParams({ start_date: "2026-02-30", end_date: "2026-03-02" }, "2026-01-01").start_date).toBeUndefined();
  });
});

describe("catalogSearch / toApiQuery", () => {
  it("URL ↔ filtr aylanma (round trip)", () => {
    const url = `?city_id=${CITY}&console_model=PS5&console_model=PS4_PRO&min_price=50000&delivery=1&sort=price_asc&page=2`;
    const raw: Record<string, string | string[]> = {};
    for (const [k, v] of new URLSearchParams(url)) {
      const prev = raw[k];
      raw[k] = prev === undefined ? v : [...(Array.isArray(prev) ? prev : [prev]), v];
    }
    const f = parseCatalogParams(raw, TODAY);
    expect(catalogSearch(f)).toBe(url);
  });

  it("standart qiymatlar URL'ga yozilmaydi", () => {
    expect(catalogSearch({ sort: "newest", page: 1, console_model: [] })).toBe("");
  });

  it("backend'ga tiyin va offset", () => {
    const q = toApiQuery(parseCatalogParams({ min_price: "50000", max_deposit: "300000", page: "3" }, TODAY));
    expect(q).toMatchObject({ min_price: 5_000_000, max_deposit: 30_000_000, limit: 12, offset: 24, delivery: undefined });
  });
});

describe("completeRange", () => {
  it("bitta sana — bir kunlik ijara", () => {
    expect(completeRange("2026-12-25", "")).toEqual({ start: "2026-12-25", end: "2026-12-25" });
    expect(completeRange("", "")).toEqual({});
  });
});
