import { describe, expect, it } from "vitest";
import { formatRating, reviewPayload, reviewProblem, reviewStage, type BookingReviews, type Review } from "./reviews";

function review(patch: Partial<Review> = {}): Review {
  return {
    id: "r1", booking_id: "b1", listing_id: "l1", author: { id: "u1", first_name: "Aziz" }, author_role: "RENTER",
    rating: 5, comment: null, published: false, created_at: "2026-12-23T10:00:00Z", ...patch,
  };
}

function data(patch: Partial<BookingReviews> = {}): BookingReviews {
  return { can_review: false, review_deadline: "2027-01-06T10:00:00Z", mine: null, theirs: null, ...patch };
}

describe("reviewProblem", () => {
  it("reyting 1–5 bo'lishi shart", () => {
    expect(reviewProblem(null, "")).toBe("rating");
    expect(reviewProblem(0, "")).toBe("rating");
    expect(reviewProblem(6, "")).toBe("rating");
    expect(reviewProblem(2.5, "")).toBe("rating");
    expect(reviewProblem(1, "")).toBeNull();
    expect(reviewProblem(5, "")).toBeNull();
  });

  it("izoh ixtiyoriy, lekin yozilsa 3–1000 belgi (bo'sh joylarsiz)", () => {
    expect(reviewProblem(4, "   ")).toBeNull();
    expect(reviewProblem(4, " ok ")).toBe("commentShort");
    expect(reviewProblem(4, "zo'r")).toBeNull();
    expect(reviewProblem(4, "a".repeat(1000))).toBeNull();
    expect(reviewProblem(4, "a".repeat(1001))).toBe("commentLong");
  });
});

describe("reviewPayload", () => {
  it("bo'sh izoh null bo'lib ketadi, matn kesiladi", () => {
    expect(reviewPayload("b1", 5, "  ")).toEqual({ booking_id: "b1", rating: 5, comment: null });
    expect(reviewPayload("b1", 4, "  Hammasi joyida  ")).toEqual({ booking_id: "b1", rating: 4, comment: "Hammasi joyida" });
  });
});

describe("reviewStage", () => {
  it("bron yakunlanmagan — blok yo'q", () => {
    expect(reviewStage(undefined)).toBe("none");
    expect(reviewStage(data({ review_deadline: null }))).toBe("none");
  });

  it("yozish mumkin", () => {
    expect(reviewStage(data({ can_review: true }))).toBe("write");
  });

  it("men yozdim: yopiq — kutish, ochilgan — tayyor", () => {
    expect(reviewStage(data({ mine: review({ published: false }) }))).toBe("waiting");
    expect(reviewStage(data({ mine: review({ published: true }), theirs: review({ author_role: "HOST" }) }))).toBe("done");
  });

  it("yozmadim, muddat tugadi: boshqa tomonniki ochilgan bo'lsa ham ko'rinadi", () => {
    expect(reviewStage(data())).toBe("missed");
    expect(reviewStage(data({ theirs: review({ author_role: "HOST", published: true }) }))).toBe("done");
  });
});

describe("formatRating", () => {
  it("bitta kasr xonasi", () => {
    expect(formatRating(4.75)).toBe("4.8");
    expect(formatRating(5)).toBe("5.0");
    expect(formatRating(null)).toBeNull();
    expect(formatRating(undefined)).toBeNull();
  });
});
