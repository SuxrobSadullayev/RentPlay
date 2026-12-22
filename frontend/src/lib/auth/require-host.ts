import { redirect } from "next/navigation";
import type { Locale } from "@/i18n/config";
import { localePath } from "@/i18n/paths";
import { getCities } from "@/lib/api/public";
import { requireUser, type CurrentUser } from "@/lib/auth/session";

/** Kirmagan → login; host bo'lmagan → `/host` (u yerda "host bo'lish" tugmasi bor). */
export async function requireHost(locale: Locale, returnTo: string): Promise<CurrentUser> {
  const user = await requireUser(locale, returnTo);
  if (!user.roles.includes("HOST")) redirect(localePath(locale, "/host"));
  return user;
}

export async function cityOptions(locale: Locale) {
  const cities = await getCities();
  return cities.map((c) => ({ id: c.id, name: locale === "ru" ? c.name_ru : c.name_uz }));
}
