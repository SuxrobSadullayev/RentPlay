"use client";

import { createContext, use, type ReactNode } from "react";
import type { Locale } from "./config";
import type { Dictionary } from "./dictionaries/uz";

type I18n = { locale: Locale; dict: Dictionary };

const I18nContext = createContext<I18n | null>(null);

/**
 * Client Component'lar `next/root-params`ni o'qiy olmaydi, shuning uchun
 * layout lug'atni bir marta serverda yuklab, shu context orqali beradi.
 */
export function DictionaryProvider({ value, children }: { value: I18n; children: ReactNode }) {
  return <I18nContext value={value}>{children}</I18nContext>;
}

export function useI18n(): I18n {
  const value = use(I18nContext);
  if (!value) throw new Error("useI18n DictionaryProvider ichida ishlatilishi kerak");
  return value;
}
