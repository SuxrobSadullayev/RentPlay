import { notFound } from "next/navigation";
import type { Locale } from "@/i18n/config";
import { isStaff } from "@/lib/admin";
import { requireUser, type CurrentUser } from "@/lib/auth/session";

/**
 * Admin sahifalari uchun: kirmagan → login; admin bo'lmagan → 404 (sahifa unga umuman ko'rsatilmaydi).
 * Bu faqat UX: haqiqiy himoya backend'da — har bir `/admin/*` so'rovini u rol bo'yicha o'zi tekshiradi.
 */
export async function requireAdmin(locale: Locale, returnTo: string): Promise<CurrentUser> {
  const user = await requireUser(locale, returnTo);
  if (!isStaff(user.roles)) notFound();
  return user;
}
