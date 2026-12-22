/**
 * Auth cookie'lari. Ikkalasi ham `httpOnly`: brauzerdagi JavaScript ularni o'qiy olmaydi,
 * shuning uchun saytda XSS teshigi topilsa ham tokenlar o'g'irlanmaydi (TZ 21.1).
 *
 * `sameSite: "lax"` — boshqa saytdan yuborilgan POST so'rovga cookie qo'shilmaydi (CSRF himoyasi).
 * `secure` — production'da faqat HTTPS orqali yuboriladi.
 */
export const ACCESS_COOKIE = "rp_at";
export const REFRESH_COOKIE = "rp_rt";

/** Access token muddati tugashidan shuncha soniya oldin cookie o'chadi → yangilash oldinroq boshlanadi. */
const ACCESS_EARLY_EXPIRY_SECONDS = 30;
const REFRESH_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // backend: refresh_token_ttl_days = 30

export type TokenPair = { access_token: string; refresh_token: string; expires_in: number };

type CookieOptions = {
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: "/";
  maxAge: number;
  expires?: Date;
};

function options(maxAge: number): CookieOptions {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  };
}

/** `response.cookies` yoki `cookies()` — ikkalasida ham `set(name, value, options)` bor. */
type CookieWriter = { set(name: string, value: string, options: CookieOptions): unknown };

export function writeTokens(target: CookieWriter, tokens: TokenPair): void {
  target.set(
    ACCESS_COOKIE,
    tokens.access_token,
    options(Math.max(tokens.expires_in - ACCESS_EARLY_EXPIRY_SECONDS, 1)),
  );
  target.set(REFRESH_COOKIE, tokens.refresh_token, options(REFRESH_MAX_AGE_SECONDS));
}

/**
 * O'chirish: Max-Age=0 VA o'tgan sana (Expires). Next.js proxy cookie'larini sahifa render'iga
 * uzatganda Max-Age'ni tushirib qoldiradi; Expires esa saqlanadi, shuning uchun ikkalasi ham kerak.
 */
export function clearTokens(target: CookieWriter): void {
  const expired = { ...options(0), expires: new Date(0) };
  target.set(ACCESS_COOKIE, "", expired);
  target.set(REFRESH_COOKIE, "", expired);
}
