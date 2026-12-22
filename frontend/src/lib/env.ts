import "server-only";
import { z } from "zod";

/**
 * Server muhit o'zgaruvchilari (faqat Next.js serverida o'qiladi, brauzerga chiqmaydi).
 * Ishga tushganda bir marta tekshiriladi: noto'g'ri URL bo'lsa, xato darhol ko'rinadi,
 * birinchi so'rovda "undefined/api/..." bo'lib emas.
 */
const schema = z.object({
  // Backend manzili (yo'lsiz): http://127.0.0.1:8000. Next.js server backend'ga shu orqali boradi.
  API_ORIGIN: z.url().default("http://127.0.0.1:8000"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export const env = schema.parse(process.env);
