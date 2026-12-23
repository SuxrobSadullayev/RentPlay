import { describe, expect, it } from "vitest";
import { telegramBotName } from "./telegram";

describe("telegramBotName", () => {
  it("faqat t.me bot havolasini qabul qiladi", () => {
    expect(telegramBotName("https://t.me/rentplaygo_bot")).toBe("@rentplaygo_bot");
    expect(telegramBotName("http://t.me/rentplaygo_bot")).toBeNull();
    expect(telegramBotName("https://t.me.evil.uz/rentplaygo_bot")).toBeNull();
    expect(telegramBotName("https://t.me/rentplaygo_bot?start=x")).toBeNull();
    expect(telegramBotName("javascript:alert(1)")).toBeNull();
    expect(telegramBotName(null)).toBeNull();
  });
});
