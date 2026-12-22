/**
 * Sessiya ro'yxati uchun User-Agent'dan qisqa nom: "Chrome · Windows".
 * To'liq aniqlik shart emas (bu xavfsizlik tekshiruvi emas) — foydalanuvchi qurilmasini tanisa yetarli.
 * Tartib muhim: Edge va Opera ham "Chrome" so'zini o'z ichiga oladi, Chrome esa "Safari"ni.
 */
const BROWSERS: [RegExp, string][] = [
  [/Edg\//, "Edge"],
  [/OPR\/|Opera/, "Opera"],
  [/YaBrowser\//, "Yandex"],
  [/Firefox\//, "Firefox"],
  [/Chrome\/|CriOS\//, "Chrome"],
  [/Safari\//, "Safari"],
];

const SYSTEMS: [RegExp, string][] = [
  [/Android/, "Android"],
  [/iPhone|iPad|iPod/, "iOS"],
  [/Windows/, "Windows"],
  [/Mac OS X|Macintosh/, "macOS"],
  [/Linux/, "Linux"],
];

export function describeUserAgent(ua: string | null | undefined): string | null {
  if (!ua) return null;
  const browser = BROWSERS.find(([re]) => re.test(ua))?.[1];
  const system = SYSTEMS.find(([re]) => re.test(ua))?.[1];
  if (!browser && !system) return ua.slice(0, 60);
  return [browser, system].filter(Boolean).join(" · ");
}
