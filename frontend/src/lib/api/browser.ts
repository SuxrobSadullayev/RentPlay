import { ApiError, toApiError } from "./errors";

/**
 * Brauzerdan so'rov yuborish. Backend'ga to'g'ridan-to'g'ri emas, o'z Next.js serverimiz orqali:
 *   - `/api/auth/*`    — kirish/chiqish (tokenlar httpOnly cookie'ga yoziladi)
 *   - `/api/backend/*` — qolgan hammasi (server cookie'dagi tokenni qo'shib backend'ga uzatadi)
 * Cookie'lar avtomatik yuboriladi; JavaScript tokenni ko'rmaydi va saqlamaydi.
 */
type Options = { method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; json?: unknown; formData?: FormData };

export async function request<T>(url: string, { method = "GET", json, formData }: Options = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      credentials: "same-origin",
      headers: json !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: json !== undefined ? JSON.stringify(json) : formData,
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "Network error");
  }

  if (response.status === 204) return undefined as T;
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw toApiError(response.status, body);
  return body as T;
}

/** "/bookings" → "/api/backend/bookings" */
export const backendUrl = (path: string) => `/api/backend${path.startsWith("/") ? path : `/${path}`}`;
