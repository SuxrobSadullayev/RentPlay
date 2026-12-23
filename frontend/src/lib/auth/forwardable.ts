/**
 * Brauzer `/api/backend/...` orqali qaysi backend yo'llariga chiqa oladi.
 *
 * Token QAYTARADIGAN auth endpoint'lari (login, refresh, ...) bu yerdan yopiq: ular faqat
 * `/api/auth/*` orqali ishlaydi, u yerda tokenlar cookie'ga yoziladi va JavaScript'ga berilmaydi.
 * Payme webhook'i ham brauzer uchun emas.
 */
// ws-ticket — 60 soniyalik WebSocket chiptasi: faqat /ws ga kirish uchun yaraydi, access token emas.
const AUTH_ALLOWED = new Set(["me", "sessions", "ws-ticket"]);

export function isForwardablePath(path: string[]): boolean {
  if (path.length === 0) return false;
  // "..", "." va bo'sh segmentlar orqali boshqa yo'lga "sakrash"ni taqiqlaymiz.
  if (path.some((s) => s === "" || s === "." || s === ".." || s.includes("/") || s.includes("\\"))) {
    return false;
  }
  const [head, second] = path;
  if (head === "auth") return second !== undefined && AUTH_ALLOWED.has(second);
  if (head === "payments") return false;
  return true;
}
