import { describe, expect, it } from "vitest";
import { isForwardablePath } from "./forwardable";

describe("isForwardablePath", () => {
  it("oddiy API yo'llarini o'tkazadi", () => {
    expect(isForwardablePath(["bookings"])).toBe(true);
    expect(isForwardablePath(["listings", "abc", "images"])).toBe(true);
    expect(isForwardablePath(["auth", "me"])).toBe(true);
    expect(isForwardablePath(["auth", "sessions", "123"])).toBe(true);
    expect(isForwardablePath(["auth", "ws-ticket"])).toBe(true);
  });

  it("token beradigan auth endpoint'larini yopadi", () => {
    for (const p of ["login", "refresh", "register", "verify-otp", "send-otp", "logout"]) {
      expect(isForwardablePath(["auth", p])).toBe(false);
    }
    expect(isForwardablePath(["auth"])).toBe(false);
  });

  it("payme webhook va yo'l sakrashlarini yopadi", () => {
    expect(isForwardablePath(["payments", "payme"])).toBe(false);
    expect(isForwardablePath(["listings", "..", "auth", "refresh"])).toBe(false);
    expect(isForwardablePath(["a%2F..", "x"].map(decodeURIComponent))).toBe(false);
    expect(isForwardablePath([])).toBe(false);
  });
});
