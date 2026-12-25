import { describe, expect, it } from "vitest";
import { cardDigits, cardProblems, groupCard, payoutProblems } from "./payouts";

describe("cardProblems (backend PayoutCardIn)", () => {
  it("probel va chiziqcha bilan yozilgan raqam qabul qilinadi", () => {
    expect(cardProblems({ number: "8600 1234-1234 5678", holder: "Ali Valiyev" })).toEqual({});
    expect(cardDigits("8600 1234-1234 5678")).toBe("8600123412345678");
  });
  it("noto'g'ri raqam va qisqa ism", () => {
    expect(cardProblems({ number: "8600 1234 1234 567", holder: " A " })).toEqual({ number: true, holder: true });
    expect(cardProblems({ number: "8600abcd12345678", holder: "Ali V" })).toEqual({ number: true });
  });
});

it("groupCard", () => expect(groupCard("8600123412345678")).toBe("8600 1234 1234 5678"));

describe("payoutProblems (backend PayoutIn)", () => {
  it("sana bugun yoki oldin, raqam kamida 3 belgi", () => {
    expect(payoutProblems({ reference: "P2P 77", paidOn: "2026-12-25" }, "2026-12-25")).toEqual({});
    expect(payoutProblems({ reference: " x ", paidOn: "2026-12-26" }, "2026-12-25")).toEqual({ reference: true, paidOn: true });
    expect(payoutProblems({ reference: "P2P 77", paidOn: "" }, "2026-12-25")).toEqual({ paidOn: true });
  });
});
