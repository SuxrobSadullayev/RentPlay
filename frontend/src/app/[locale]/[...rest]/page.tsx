import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary } from "@/i18n/get-dictionary";

/**
 * 404 sarlavhasi (WCAG 2.4.2). Ikki joyda: dev rejimda Next shu sahifaning metadata'sini oladi, production'da esa
 * `not-found.tsx`nikini — bittasini olib tashlasangiz, boshqa rejimda umumiy sayt sarlavhasi chiqadi (e2e tekshiradi).
 */
export async function generateMetadata(): Promise<Metadata> {
  const { dict } = await getDictionary();
  return { title: dict.notFound.title };
}

/**
 * Hech bir sahifaga mos kelmagan har qanday yo'l (/uz/nimadir) shu yerga tushadi va
 * tilga mos `[locale]/not-found.tsx` ko'rsatiladi. Busiz Next.js'ning inglizcha
 * standart 404 sahifasi chiqadi (header, footer va tarjimasiz).
 */
export default function CatchAll(): never {
  notFound();
}
