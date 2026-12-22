import "server-only";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import type { Locale } from "@/i18n/config";
import { localePath } from "@/i18n/paths";
import type { components } from "@/lib/api/schema";
import { backendFetch, clientHeaders } from "./backend";
import { ACCESS_COOKIE } from "./cookies";

export type CurrentUser = components["schemas"]["UserOut"];

/**
 * Joriy foydalanuvchi (Server Component'lar uchun). Token yo'q yoki yaroqsiz bo'lsa — null.
 *
 * Token yangilash bu yerda EMAS, `proxy.ts`da: Server Component render paytida cookie yoza
 * olmaydi. Proxy sahifa render bo'lishidan oldin ishlaydi va yangi access token'ni shu
 * so'rovning cookie'siga ham qo'yadi, shuning uchun bu yerga doim yaroqli token keladi.
 *
 * `cache()` — bitta sahifa render'ida (header + sahifa) backend'ga faqat bir marta murojaat.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!token) return null;

  const response = await backendFetch("/api/v1/auth/me", {
    accessToken: token,
    client: clientHeaders(await headers()),
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error(`auth/me: HTTP ${response.status}`);
  return (await response.json()) as CurrentUser;
});

/** Kirish talab qilinadigan sahifalar uchun: foydalanuvchi bo'lmasa login sahifasiga, qaytish manzili bilan. */
export async function requireUser(locale: Locale, returnTo: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect(`${localePath(locale, "/login")}?next=${encodeURIComponent(localePath(locale, returnTo))}`);
  }
  return user;
}
