import { describe, expect, it } from "vitest";
import {
  EMPTY_FORM,
  cleanItems,
  createPayload,
  firstInvalidStep,
  imageProblem,
  listingActions,
  moveItem,
  parseWhole,
  readinessProblems,
  stepPayload,
  validateStep,
  type ListingForm,
  type OwnListing,
} from "./host-listings";

const YEAR = 2026;
const CITY = "e6be670c-1111-4222-8333-944444444444";

const filled: ListingForm = {
  ...EMPTY_FORM,
  title: "PS5 Slim, 2 joystik",
  description: "Yaxshi holatda, hammasi ishlaydi, qutisi bilan.",
  console_model: "PS5_SLIM",
  condition: "EXCELLENT",
  manufacture_year: "2024",
  games: [" FIFA 25 ", "fifa 25", "", "GTA V"],
  daily_price: "150 000",
  deposit_amount: "500000",
  min_rental_days: "2",
  max_rental_days: "14",
  city_id: CITY,
  pickup_address: "Chilonzor 9, 12-uy",
};

describe("parseWhole", () => {
  it("accepts whole numbers in range, strips spaces", () => {
    expect(parseWhole("150 000", 1000, 5_000_000)).toBe(150000);
    expect(parseWhole("1000", 1000, 2000)).toBe(1000);
  });
  it("rejects decimals, negatives, text and out of range", () => {
    for (const v of ["1.5", "-1", "abc", "", "999", "2001"]) expect(parseWhole(v, 1000, 2000)).toBeNull();
  });
});

describe("cleanItems", () => {
  it("trims, drops empty and case-insensitive duplicates", () => {
    expect(cleanItems([" FIFA 25 ", "fifa 25", "", "GTA  V"])).toEqual(["FIFA 25", "GTA V"]);
  });
});

describe("validateStep", () => {
  it("passes a filled form on every step", () => {
    for (const s of ["console", "kit", "pricing", "location"] as const) {
      expect(validateStep(s, filled, YEAR)).toEqual({});
    }
    expect(firstInvalidStep(filled, YEAR)).toBeNull();
  });

  it("console: title, description, model, condition, year", () => {
    expect(validateStep("console", EMPTY_FORM, YEAR)).toEqual({
      title: "required",
      description: "descriptionLength",
      console_model: "required",
      condition: "required",
    });
    const e = validateStep("console", { ...filled, title: "PS5", manufacture_year: "2027" }, YEAR);
    expect(e).toEqual({ title: "titleLength", manufacture_year: "year" });
    expect(validateStep("console", { ...filled, manufacture_year: "2012" }, YEAR).manufacture_year).toBe("year");
  });

  it("kit: controllers 0..8, item limits", () => {
    expect(validateStep("kit", { ...filled, controllers_count: "9" }, YEAR).controllers_count).toBe("controllers");
    expect(validateStep("kit", { ...filled, controllers_count: "0" }, YEAR)).toEqual({});
    expect(validateStep("kit", { ...filled, games: ["x".repeat(81)] }, YEAR).games).toBe("itemLength");
    const many = Array.from({ length: 21 }, (_, i) => `Item ${i}`);
    expect(validateStep("kit", { ...filled, accessories: many }, YEAR).accessories).toBe("tooManyAccessories");
  });

  it("pricing: price bounds and max ≥ min", () => {
    expect(validateStep("pricing", { ...filled, daily_price: "999" }, YEAR).daily_price).toBe("dailyPrice");
    expect(validateStep("pricing", { ...filled, daily_price: "1500.5" }, YEAR).daily_price).toBe("dailyPrice");
    expect(validateStep("pricing", { ...filled, min_rental_days: "5", max_rental_days: "3" }, YEAR).max_rental_days)
      .toBe("maxBelowMin");
    expect(validateStep("pricing", { ...filled, max_rental_days: "" }, YEAR)).toEqual({});
  });

  it("location: city, at least one method, address for pickup, price for delivery", () => {
    const none = { ...filled, pickup_available: false, delivery_available: false };
    expect(validateStep("location", none, YEAR).pickup_available).toBe("noFulfillment");
    expect(validateStep("location", { ...filled, city_id: "", pickup_address: "abc" }, YEAR))
      .toEqual({ city_id: "required", pickup_address: "address" });
    const delivery = { ...filled, pickup_available: false, delivery_available: true, pickup_address: "" };
    expect(validateStep("location", delivery, YEAR).delivery_price).toBe("deliveryPrice");
    expect(validateStep("location", { ...delivery, delivery_price: "0" }, YEAR)).toEqual({});
  });
});

describe("payloads", () => {
  it("converts so'm to tiyin and cleans lists", () => {
    expect(stepPayload("pricing", filled)).toEqual({
      daily_price: 15_000_000,
      deposit_amount: 50_000_000,
      min_rental_days: 2,
      max_rental_days: 14,
    });
    expect(stepPayload("kit", filled).games).toEqual(["FIFA 25", "GTA V"]);
  });

  it("empty optional values become null", () => {
    const p = stepPayload("console", { ...filled, manufacture_year: "" });
    expect(p.manufacture_year).toBeNull();
    expect(stepPayload("pricing", { ...filled, max_rental_days: "" }).max_rental_days).toBeNull();
    expect(stepPayload("location", filled)).toMatchObject({ district_id: null, delivery_price: null });
  });

  it("createPayload merges all form steps and refuses an unvalidated form", () => {
    const p = createPayload(filled);
    expect(p).toMatchObject({ title: "PS5 Slim, 2 joystik", daily_price: 15_000_000, city_id: CITY, pickup_available: true });
    expect(() => createPayload(EMPTY_FORM)).toThrow();
  });
});

describe("listingActions", () => {
  it("mirrors the backend state machine", () => {
    expect(listingActions("DRAFT")).toMatchObject({ edit: true, submit: true, pause: false, view: false });
    expect(listingActions("ACTIVE")).toMatchObject({ edit: true, submit: false, pause: true, view: true });
    expect(listingActions("PAUSED")).toMatchObject({ resume: true, pause: false });
    expect(listingActions("PENDING_MODERATION")).toMatchObject({ edit: false, submit: false, archive: true });
    expect(listingActions("HIDDEN")).toMatchObject({ edit: false, resume: false });
    expect(listingActions("ARCHIVED").archive).toBe(false);
  });
});

describe("readinessProblems", () => {
  const listing = {
    description: "x".repeat(20),
    pickup_available: true,
    delivery_available: false,
    pickup_address: "Manzil 1",
    images: [{ id: "1", url: "/a.webp", width: 1, height: 1 }],
  } as OwnListing;

  it("is empty for a complete listing", () => {
    expect(readinessProblems(listing)).toEqual([]);
  });
  it("lists what is missing", () => {
    expect(readinessProblems({ ...listing, description: "short", pickup_address: null, images: [] }))
      .toEqual(["description", "address", "photo"]);
    expect(readinessProblems({ ...listing, pickup_available: false })).toEqual(["fulfillment"]);
  });
});

describe("images", () => {
  it("accepts jpg/png/webp up to 10 MB", () => {
    expect(imageProblem({ type: "image/webp", size: 1000 })).toBeNull();
    expect(imageProblem({ type: "image/gif", size: 1000 })).toBe("type");
    expect(imageProblem({ type: "image/jpeg", size: 10 * 1024 * 1024 + 1 })).toBe("size");
  });
  it("moveItem reorders and ignores out-of-range moves", () => {
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
    expect(moveItem(["a", "b"], 0, 5)).toEqual(["a", "b"]);
  });
});
