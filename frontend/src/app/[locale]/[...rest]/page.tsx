import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary } from "@/i18n/get-dictionary";

/** Brauzer yorlig'i va ekran o'quvchi sahifa nomini aytadi (WCAG 2.4.2) — umumiy sayt sarlavhasi emas. */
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
