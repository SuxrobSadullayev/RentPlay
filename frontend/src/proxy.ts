import { NextResponse, type NextRequest } from "next/server";
import { LOCALE_COOKIE, isLocale } from "@/i18n/config";
import { negotiateLocale } from "@/i18n/negotiate";
import { clientHeaders, refreshTokens } from "@/lib/auth/backend";
import { ACCESS_COOKIE, REFRESH_COOKIE, clearTokens, writeTokens } from "@/lib/auth/cookies";

/**
 * Har bir sahifa so'rovidan oldin ishlaydi (Next.js 16 da "middleware" endi "proxy" deyiladi).
 *
 * 1) Til: URL doim /uz/... yoki /ru/... bilan boshlanadi. Til bo'lmasa: cookie → Accept-Language → uz.
 *    Har bir tilning o'z URL'i bo'lgani uchun qidiruv tizimlari ikkalasini ham indekslaydi.
 * 2) Sessiya: access token cookie'si muddati o'tib o'chgan, refresh token esa bor bo'lsa, shu yerda
 *    yangilaymiz. Server Component'lar render paytida cookie yoza olmaydi, proxy esa oladi: yangi
 *    tokenlar javobga (brauzer saqlaydi) VA shu so'rovning o'ziga (sahifa darhol ko'radi) qo'yiladi.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const first = pathname.split("/")[1];

  if (!isLocale(first)) {
    const saved = request.cookies.get(LOCALE_COOKIE)?.value;
    const locale = isLocale(saved) ? saved : negotiateLocale(request.headers.get("accept-language"));
    const url = request.nextUrl.clone();
    url.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
    return NextResponse.redirect(url);
  }

  const { response, sessionEnded } = await withFreshSession(request);

  // Foydalanuvchi tilni almashtirsa, keyingi safar "/" ham shu tilda ochiladi.
  if (request.cookies.get(LOCALE_COOKIE)?.value !== first) {
    response.cookies.set(LOCALE_COOKIE, first, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  }
  if (sessionEnded) clearTokens(response.cookies);
  return response;
}

async function withFreshSession(request: NextRequest): Promise<{ response: NextResponse; sessionEnded: boolean }> {
  const refresh = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!refresh || request.cookies.has(ACCESS_COOKIE)) return { response: NextResponse.next(), sessionEnded: false };

  const result = await refreshTokens(refresh, clientHeaders(request.headers));
  if (result.ok) {
    // `response.cookies`ga yozilgan cookie'larni Next.js shu so'rovning render'iga ham beradi,
    // shuning uchun sahifa yangi access token'ni darhol ko'radi.
    const response = NextResponse.next();
    writeTokens(response.cookies, result.tokens);
    return { response, sessionEnded: false };
  }
  if (result.reason === "invalid") {
    // Sessiya tugagan (chiqilgan, parol o'zgargan, bloklangan): render ham, brauzer ham cookie'siz qoladi.
    request.cookies.delete(REFRESH_COOKIE);
    return { response: NextResponse.next({ request: { headers: request.headers } }), sessionEnded: true };
  }
  // Backend vaqtincha ishlamayapti — sahifa mehmon sifatida ochiladi, cookie saqlanib qoladi.
  return { response: NextResponse.next(), sessionEnded: false };
}

export const config = {
  // API route'lar, Next.js ichki fayllari va nuqtali fayllar (favicon.ico, robots.txt) tegilmaydi.
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
