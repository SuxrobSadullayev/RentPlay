import { notFound } from "next/navigation";

/**
 * Hech bir sahifaga mos kelmagan har qanday yo'l (/uz/nimadir) shu yerga tushadi va
 * tilga mos `[locale]/not-found.tsx` ko'rsatiladi. Busiz Next.js'ning inglizcha
 * standart 404 sahifasi chiqadi (header, footer va tarjimasiz).
 */
export default function CatchAll(): never {
  notFound();
}
