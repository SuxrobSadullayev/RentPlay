import { isLocale, locales, type Locale } from "./config";

/** "/catalog" → "/uz/catalog". Barcha ichki havolalar shu orqali quriladi. */
export function localePath(locale: Locale, path: string): string {
  const clean = path.startsWith("/") ? path : `/${path}`;
  return clean === "/" ? `/${locale}` : `/${locale}${clean}`;
}

/** "/uz/catalog?x=1" ni boshqa tilga o'tkazadi: "/ru/catalog?x=1". */
export function switchLocalePath(pathname: string, target: Locale): string {
  const segments = pathname.split("/");
  if (isLocale(segments[1])) {
    segments[1] = target;
    return segments.join("/") || `/${target}`;
  }
  return localePath(target, pathname);
}

/**
 * Ochiq sahifa uchun canonical + hreflang (TZ 18 SEO): qidiruv tizimi uz va ru versiyalarni bitta sahifaning
 * tarjimalari deb biladi va foydalanuvchiga o'z tilidagisini ko'rsatadi. `x-default` — o'zbekcha.
 */
export function localeAlternates(locale: Locale, path: string) {
  const languages: Record<string, string> = Object.fromEntries(locales.map((l) => [l, localePath(l, path)]));
  languages["x-default"] = localePath("uz", path);
  return { canonical: localePath(locale, path), languages };
}
