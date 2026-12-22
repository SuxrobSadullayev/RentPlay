/**
 * Telefon raqami — backend `core/phone.py` bilan AYNAN bir xil qoida.
 * Foydalanuvchi "90 123 45 67", "+998901234567" yoki "998 90 123-45-67" yozishi mumkin;
 * backend'ga doim "+998XXXXXXXXX" yuboriladi. Brauzerdagi tekshiruv faqat qulaylik uchun —
 * haqiqiy tekshiruv baribir backend'da.
 */
export function normalizeUzPhone(value: string): string | null {
  const digits = value.replace(/[\s\-()+]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  const full = digits.length === 9 ? `998${digits}` : digits;
  if (full.length !== 12 || !full.startsWith("998")) return null;
  return `+${full}`;
}

/** "+998901234567" → "+998 90 123 45 67" (ko'rsatish uchun). */
export function formatUzPhone(phone: string): string {
  const m = /^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(phone);
  return m ? `+998 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : phone;
}

/** Kiritish maydoni uchun: "901234567" → "90 123 45 67" (faqat 9 ta mahalliy raqam). */
export function formatLocalDigits(value: string): string {
  const d = value.replace(/\D/g, "").slice(0, 9);
  return [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean).join(" ");
}
