import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { backendFetch, clientHeaders, refreshTokens } from "./backend";
import { ACCESS_COOKIE, REFRESH_COOKIE, clearTokens, writeTokens, type TokenPair } from "./cookies";
import { backendUnavailable, forbiddenOrigin, isSameOrigin, relay } from "./route-helpers";

/**
 * Token QAYTARMAYDIGAN auth endpoint'lari (send-otp, reset-password): so'rovni backend'ga uzatamiz xolos.
 */
export function passthrough(backendPath: string) {
  return async function POST(request: NextRequest): Promise<Response> {
    if (!isSameOrigin(request)) return forbiddenOrigin();
    try {
      const response = await backendFetch(backendPath, {
        method: "POST",
        contentType: "application/json",
        body: await request.text(),
        client: clientHeaders(request.headers),
      });
      return relay(response);
    } catch {
      return backendUnavailable();
    }
  };
}

/**
 * Token QAYTARADIGAN endpoint'lar (register, verify-otp, login).
 * Backend javobidagi tokenlar httpOnly cookie'ga yoziladi, brauzerga esa faqat `user` qaytadi:
 * JavaScript tokenni hech qachon ko'rmaydi.
 */
export function issuesTokens(backendPath: string) {
  return async function POST(request: NextRequest): Promise<Response> {
    if (!isSameOrigin(request)) return forbiddenOrigin();
    let response: Response;
    try {
      response = await backendFetch(backendPath, {
        method: "POST",
        contentType: "application/json",
        body: await request.text(),
        client: clientHeaders(request.headers),
      });
    } catch {
      return backendUnavailable();
    }
    if (!response.ok) return relay(response);

    const data = (await response.json()) as TokenPair & { user: unknown };
    const result = NextResponse.json({ user: data.user }, { status: response.status });
    result.headers.set("Cache-Control", "no-store");
    writeTokens(result.cookies, data);
    return result;
  };
}

/** Chiqish: backend'da sessiyani yopamiz va cookie'larni o'chiramiz (backend xato bersa ham). */
export async function logout(request: NextRequest): Promise<Response> {
  if (!isSameOrigin(request)) return forbiddenOrigin();
  const client = clientHeaders(request.headers);
  let token = request.cookies.get(ACCESS_COOKIE)?.value;
  // Access cookie muddati o'tgan bo'lsa, backend'dagi sessiyani yopish uchun avval yangisini olamiz.
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!token && refresh) {
    const refreshed = await refreshTokens(refresh, client);
    if (refreshed.ok) token = refreshed.tokens.access_token;
  }
  if (token) {
    try {
      await backendFetch("/api/v1/auth/logout", {
        method: "POST",
        accessToken: token,
        client,
      });
    } catch {
      // Backend ishlamasa ham foydalanuvchi bu qurilmada chiqishi kerak.
    }
  }
  const result = new NextResponse(null, { status: 204 });
  clearTokens(result.cookies);
  return result;
}
