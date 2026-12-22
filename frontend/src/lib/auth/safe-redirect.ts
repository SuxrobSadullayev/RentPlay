/**
 * `?next=` parametri faqat O'Z saytimizdagi yo'l bo'lishi mumkin.
 * Aks holda "rentplay.uz/login?next=https://yomon-sayt.com" havolasi kirgandan keyin
 * foydalanuvchini begona saytga olib ketardi (open redirect — fishing uchun ishlatiladi).
 */
export function safeNextPath(value: string | null | undefined, fallback: string): string {
  if (!value) return fallback;
  // "/" bilan boshlanishi, lekin "//" (boshqa domen) yoki "/\" bo'lmasligi kerak.
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  try {
    const url = new URL(value, "http://local.invalid");
    if (url.origin !== "http://local.invalid") return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
