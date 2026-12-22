import { NextResponse, type NextRequest } from "next/server";
import { LOCALE_COOKIE, isLocale } from "@/i18n/config";
import { negotiateLocale } from "@/i18n/negotiate";

/**
 * Har bir sahifa so'rovidan oldin ishlaydi (Next.js 16 da "middleware" endi "proxy" deyiladi).
 *
 * Vazifasi: URL doim tildan boshlansin (/uz/..., /ru/...). Til bo'lmasa:
 *   1) avval tanlangan til (cookie), 2) brauzer tili (Accept-Language), 3) o'zbekcha.
 * Bu SEO uchun ham kerak: har bir tilning o'z URL'i bo'ladi va qidiruv tizimlari ikkalasini indekslaydi.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const first = pathname.split("/")[1];

  if (isLocale(first)) {
    const response = NextResponse.next();
    // Foydalanuvchi tilni almashtirsa, keyingi safar "/" ham shu tilda ochiladi.
    if (request.cookies.get(LOCALE_COOKIE)?.value !== first) {
      response.cookies.set(LOCALE_COOKIE, first, {
        path: "/",
        maxAge: 60 * 60 * 24 * 365,
        sameSite: "lax",
      });
    }
    return response;
  }

  const saved = request.cookies.get(LOCALE_COOKIE)?.value;
  const locale = isLocale(saved) ? saved : negotiateLocale(request.headers.get("accept-language"));

  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
  return NextResponse.redirect(url);
}

export const config = {
  // API route'lar, Next.js ichki fayllari va nuqtali fayllar (favicon.ico, robots.txt) tegilmaydi.
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
