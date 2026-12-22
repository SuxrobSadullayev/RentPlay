import { notFound } from "next/navigation";
import { locale as localeParam } from "next/root-params";
import { isLocale, type Locale } from "./config";
import type { Dictionary } from "./dictionaries/uz";

// Har bir til alohida yuklanadi: ruscha sahifa o'zbekcha lug'atni yuklamaydi.
const loaders: Record<Locale, () => Promise<Dictionary>> = {
  uz: () => import("./dictionaries/uz").then((m) => m.default),
  ru: () => import("./dictionaries/ru").then((m) => m.default),
};

/**
 * Joriy sahifaning tili. `next/root-params` URL'dagi `[locale]` qismini
 * istalgan Server Component'da props uzatmasdan o'qiydi.
 */
export async function getLocale(): Promise<Locale> {
  const value = await localeParam();
  if (!isLocale(value)) notFound();
  return value;
}

export async function getDictionary(): Promise<{ locale: Locale; dict: Dictionary }> {
  const locale = await getLocale();
  return { locale, dict: await loaders[locale]() };
}
