import { describe, expect, it } from "vitest";
import { formatLocalDigits, formatUzPhone, normalizeUzPhone } from "./phone";

describe("normalizeUzPhone (backend core/phone.py bilan bir xil)", () => {
  it("turli yozuvlarni bitta formatga keltiradi", () => {
    for (const v of ["901234567", "90 123 45 67", "+998901234567", "998 (90) 123-45-67"]) {
      expect(normalizeUzPhone(v)).toBe("+998901234567");
    }
  });

  it("noto'g'ri raqamlarni rad etadi", () => {
    for (const v of ["", "12345", "+7 901 234 56 78", "90123456a", "9989012345678"]) {
      expect(normalizeUzPhone(v)).toBeNull();
    }
  });
});

describe("formatlash", () => {
  it("to'liq raqamni chiroyli ko'rsatadi", () => {
    expect(formatUzPhone("+998901234567")).toBe("+998 90 123 45 67");
  });

  it("kiritilayotgan raqamni guruhlaydi va 9 ta raqamdan oshirmaydi", () => {
    expect(formatLocalDigits("9012")).toBe("90 12");
    expect(formatLocalDigits("90-123-45-67-89")).toBe("90 123 45 67");
  });
});
