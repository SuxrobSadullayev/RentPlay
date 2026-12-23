import "server-only";
import { z } from "@/lib/zod";

/**
 * Server muhit o'zgaruvchilari (faqat Next.js serverida o'qiladi, brauzerga chiqmaydi).
 * Ishga tushganda bir marta tekshiriladi: noto'g'ri URL bo'lsa, xato darhol ko'rinadi,
 * birinchi so'rovda "undefined/api/..." bo'lib emas.
 */
const schema = z.object({
  // Backend manzili (yo'lsiz): http://127.0.0.1:8000. Next.js server backend'ga shu orqali boradi.
  API_ORIGIN: z.url().default("http://127.0.0.1:8000"),
  // true faqat Next.js X-Forwarded-For'ni O'ZI yozadigan proksi (nginx) ortida ishlaganda.
  // Aks holda mijoz soxta IP yuborib, backend'ning IP bo'yicha login cheklovini aylanib o'tishi mumkin.
  TRUST_PROXY_HEADERS: z.stringbool().default(false),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export const env = schema.parse(process.env);
