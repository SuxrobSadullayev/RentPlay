import { NextResponse, type NextRequest } from "next/server";
import { backendFetch, clientHeaders, refreshTokens } from "@/lib/auth/backend";
import { ACCESS_COOKIE, REFRESH_COOKIE, clearTokens, writeTokens, type TokenPair } from "@/lib/auth/cookies";
import { backendUnavailable, forbiddenOrigin, isSameOrigin, relay } from "@/lib/auth/route-helpers";
import { isForwardablePath } from "@/lib/auth/forwardable";

/**
 * Brauzerdagi kod backend'ga shu yo'l orqali murojaat qiladi: `/api/backend/bookings` → `/api/v1/bookings`.
 * Bu yerda httpOnly cookie'dagi access token `Authorization` sarlavhasiga qo'yiladi. Token eskirgan
 * bo'lsa (401), refresh token bilan yangilanadi va so'rov bir marta qayta yuboriladi.
 */
async function handle(request: NextRequest, ctx: RouteContext<"/api/backend/[...path]">): Promise<Response> {
  const { path } = await ctx.params;
  if (!isForwardablePath(path)) {
    return Response.json({ error: { code: "NOT_FOUND", message: "Topilmadi" } }, { status: 404 });
  }
  const method = request.method;
  if (method !== "GET" && !isSameOrigin(request)) return forbiddenOrigin();

  const target = `/api/v1/${path.map(encodeURIComponent).join("/")}${request.nextUrl.search}`;
  const client = clientHeaders(request.headers);
  // Qayta yuborish uchun body xotirada saqlanadi (rasm yuklashlar backend chegarasidan oshmaydi).
  const body = method === "GET" || method === "HEAD" ? null : await request.arrayBuffer();
  const contentType = request.headers.get("content-type");

  const send = (accessToken: string | null) =>
    backendFetch(target, { method, body, contentType, accessToken, client });

  let access = request.cookies.get(ACCESS_COOKIE)?.value ?? null;
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value ?? null;
  let renewed: TokenPair | null = null;
  let sessionEnded = false;

  try {
    // Access cookie muddati o'tib o'chgan bo'lsa — so'rovdan OLDIN yangilaymiz (keraksiz 401 bo'lmasin).
    if (!access && refresh) {
      const result = await refreshTokens(refresh, client);
      if (result.ok) {
        renewed = result.tokens;
        access = result.tokens.access_token;
      } else if (result.reason === "invalid") {
        sessionEnded = true;
      }
    }

    let response = await send(access);

    // Token backend tomonida bekor bo'lgan bo'lishi mumkin (masalan, parol o'zgargan) — bir marta yangilab ko'ramiz.
    if (response.status === 401 && refresh && !renewed && !sessionEnded) {
      const result = await refreshTokens(refresh, client);
      if (result.ok) {
        renewed = result.tokens;
        response = await send(result.tokens.access_token);
      } else if (result.reason === "invalid") {
        sessionEnded = true;
      }
    }

    const relayed = await relay(response);
    if (!renewed && !sessionEnded) return relayed;

    const result = new NextResponse(relayed.body, { status: relayed.status, headers: relayed.headers });
    if (renewed) writeTokens(result.cookies, renewed);
    else clearTokens(result.cookies);
    return result;
  } catch {
    return backendUnavailable();
  }
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };
