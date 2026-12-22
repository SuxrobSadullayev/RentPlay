/**
 * Backend xatolarini bitta turga keltiradi.
 *
 * Backend ikki xil shaklda xato qaytaradi:
 *   - biznes xatolari:     {"error": {"code": "DATES_UNAVAILABLE", "message": "..."}}
 *   - validatsiya (422):   {"detail": [{"loc": [...], "msg": "..."}]}  (FastAPI standarti)
 * Frontend esa doim `ApiError`ni ko'radi: `code` — shartli mantiq uchun, `message` — odamga ko'rsatish uchun.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type ValidationItem = { loc?: unknown[]; msg?: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function toApiError(status: number, body: unknown): ApiError {
  if (isRecord(body) && isRecord(body.error)) {
    const { code, message } = body.error;
    if (typeof code === "string" && typeof message === "string") {
      return new ApiError(status, code, message);
    }
  }

  if (isRecord(body) && Array.isArray(body.detail)) {
    const fields: Record<string, string> = {};
    for (const item of body.detail as ValidationItem[]) {
      // loc: ["body", "phone"] → "phone". Birinchi xato saqlanadi.
      const field = item.loc?.filter((p) => p !== "body" && p !== "query").join(".");
      if (field && item.msg && !(field in fields)) fields[field] = item.msg;
    }
    const first = Object.values(fields)[0];
    return new ApiError(status, "VALIDATION_ERROR", first ?? "Ma'lumotlar noto'g'ri", fields);
  }

  return new ApiError(status, status >= 500 ? "SERVER_ERROR" : "UNKNOWN_ERROR", `HTTP ${status}`);
}
