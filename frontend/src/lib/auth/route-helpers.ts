import "server-only";
import type { NextRequest } from "next/server";

/**
 * CSRF himoyasi: holat o'zgartiruvchi so'rov (POST/PATCH/...) faqat o'z saytimizdan kelishi kerak.
 * `sameSite=lax` cookie asosiy himoya; bu esa ikkinchi qatlam (masalan, subdomen yoki eski brauzer).
 * Zamonaviy brauzerlar `Sec-Fetch-Site` yuboradi; bo'lmasa `Origin`ni host bilan solishtiramiz.
 */
export function isSameOrigin(request: NextRequest): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";

  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function forbiddenOrigin(): Response {
  return Response.json(
    { error: { code: "CSRF_REJECTED", message: "So'rov manbai tasdiqlanmadi" } },
    { status: 403 },
  );
}

export function backendUnavailable(): Response {
  return Response.json(
    { error: { code: "BACKEND_UNAVAILABLE", message: "Server bilan aloqa yo'q. Birozdan keyin urinib ko'ring" } },
    { status: 503 },
  );
}

/** Backend javobini brauzerga o'zgarishsiz uzatish (status, body, Content-Type). */
export async function relay(response: Response): Promise<Response> {
  const headers = new Headers();
  const type = response.headers.get("content-type");
  if (type) headers.set("Content-Type", type);
  const retryAfter = response.headers.get("retry-after");
  if (retryAfter) headers.set("Retry-After", retryAfter);
  headers.set("Cache-Control", "no-store");
  const body = response.status === 204 ? null : await response.arrayBuffer();
  return new Response(body, { status: response.status, headers });
}
