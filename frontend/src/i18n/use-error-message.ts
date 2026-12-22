"use client";

import { ApiError } from "@/lib/api/errors";
import { useI18n } from "./dictionary-provider";

/**
 * Xatoni foydalanuvchi tiliga o'girib beradi. Backend xabarlari o'zbekcha; ruscha foydalanuvchi uchun
 * ma'lum kodlar lug'atdan olinadi. Noma'lum kod bo'lsa — backend xabari, u ham bo'lmasa — umumiy matn.
 */
export function useErrorMessage(): (error: unknown) => string {
  const { dict } = useI18n();
  return (error) => {
    if (error instanceof ApiError) {
      const known = (dict.apiErrors as Record<string, string>)[error.code];
      if (known) return known;
      if (error.code === "VALIDATION_ERROR" || error.status < 500) return error.message;
    }
    return dict.errors.generic;
  };
}
