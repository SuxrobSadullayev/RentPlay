import { isLocale, type Locale } from "./config";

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
