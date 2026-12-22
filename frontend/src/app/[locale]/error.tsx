"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/dictionary-provider";

/**
 * Sahifa render paytida kutilmagan xato bo'lsa, butun sayt "oq ekran" bo'lib qolmaydi:
 * header/footer joyida qoladi, foydalanuvchi qayta urinib ko'ra oladi.
 * Texnik tafsilot foydalanuvchiga ko'rsatilmaydi (faqat konsolga, `digest` server loglari bilan bog'lash uchun).
 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { dict } = useI18n();

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center gap-4 px-4 py-24 text-center">
      <h1 className="text-2xl font-bold">{dict.errors.generic}</h1>
      <Button onClick={reset}>{dict.errors.retry}</Button>
    </div>
  );
}
