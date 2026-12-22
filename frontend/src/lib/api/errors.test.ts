import { describe, expect, it } from "vitest";
import { ApiError, toApiError } from "./errors";

describe("toApiError", () => {
  it("biznes xatosini o'qiydi", () => {
    const err = toApiError(409, { error: { code: "DATES_UNAVAILABLE", message: "Sanalar band" } });
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe("DATES_UNAVAILABLE");
    expect(err.message).toBe("Sanalar band");
    expect(err.status).toBe(409);
  });

  it("FastAPI validatsiya xatosini maydonlarga ajratadi", () => {
    const err = toApiError(422, {
      detail: [
        { loc: ["body", "phone"], msg: "Telefon noto'g'ri" },
        { loc: ["body", "phone"], msg: "ikkinchi xato" },
        { loc: ["body", "first_name"], msg: "Bo'sh" },
      ],
    });
    expect(err.code).toBe("VALIDATION_ERROR");
    expect(err.fields).toEqual({ phone: "Telefon noto'g'ri", first_name: "Bo'sh" });
    expect(err.message).toBe("Telefon noto'g'ri");
  });

  it("noma'lum javobni ham ApiError qiladi", () => {
    expect(toApiError(502, "<html>").code).toBe("SERVER_ERROR");
    expect(toApiError(404, null).code).toBe("UNKNOWN_ERROR");
  });
});
