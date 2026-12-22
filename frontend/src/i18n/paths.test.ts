import { describe, expect, it } from "vitest";
import { localePath, switchLocalePath } from "./paths";

describe("localePath", () => {
  it("til prefiksini qo'shadi", () => {
    expect(localePath("uz", "/")).toBe("/uz");
    expect(localePath("ru", "/catalog")).toBe("/ru/catalog");
    expect(localePath("uz", "catalog")).toBe("/uz/catalog");
  });
});

describe("switchLocalePath", () => {
  it("birinchi segmentdagi tilni almashtiradi", () => {
    expect(switchLocalePath("/uz/catalog", "ru")).toBe("/ru/catalog");
    expect(switchLocalePath("/ru", "uz")).toBe("/uz");
  });

  it("til prefiksi bo'lmasa qo'shadi", () => {
    expect(switchLocalePath("/catalog", "ru")).toBe("/ru/catalog");
  });
});
