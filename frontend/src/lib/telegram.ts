/**
 * Backend bergan Telegram havolasidan bot nomini ("@rentplay_bot") oladi. Faqat `https://t.me/<nom>` ko'rinishidagi
 * havola qabul qilinadi — sahifaga boshqa manzil (masalan, `javascript:` yoki begona sayt) havola bo'lib tushmasin.
 * Telegram bot nomi: 5–32 belgi, lotin harflari, raqamlar va `_`.
 */
export function telegramBotName(url: string | null | undefined): string | null {
  const match = url ? /^https:\/\/t\.me\/([A-Za-z0-9_]{5,32})$/.exec(url) : null;
  return match ? `@${match[1]}` : null;
}
