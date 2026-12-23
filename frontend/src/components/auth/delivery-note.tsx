"use client";

import { SendIcon } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { formatUzPhone } from "@/lib/phone";
import { telegramBotName } from "@/lib/telegram";
import type { SendOtpOut } from "./api";

/**
 * Kod qayerga ketganini aytadi (backend `channel`):
 * - telegram — raqam botga ulangan, kod o'sha yerda;
 * - telegram_link — raqam hali ulanmagan: botni ochib «Raqamni yuborish» bosilsa, kod darhol keladi;
 * - sms — SMS.
 */
export function DeliveryNote({ delivery, phone }: { delivery: SendOtpOut; phone: string }) {
  const { dict } = useI18n();
  const t = dict.auth;
  const bot = telegramBotName(delivery.telegram_url);

  if (delivery.channel === "telegram" && bot) {
    return <p className="text-sm text-muted-foreground">{formatMessage(t.codeSentTelegram, { bot })}</p>;
  }
  if (delivery.channel === "telegram_link" && bot && delivery.telegram_url) {
    return (
      <div className="mt-2 grid gap-3 rounded-2xl border border-primary/20 bg-accent px-4 py-3.5 text-sm">
        <p className="font-semibold">{t.telegramLinkTitle}</p>
        <ol className="grid list-decimal gap-1 pl-5">
          <li>{t.telegramLinkStep1}</li>
          <li>{t.telegramLinkStep2}</li>
        </ol>
        <a
          href={delivery.telegram_url}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonVariants({ size: "lg", className: "w-full" })}
        >
          <SendIcon aria-hidden />
          {t.telegramOpen} <span className="font-normal opacity-90">{bot}</span>
          <span className="sr-only"> {t.telegramNewTab}</span>
        </a>
      </div>
    );
  }
  return (
    <p className="text-sm text-muted-foreground">{formatMessage(t.codeSentTo, { phone: formatUzPhone(phone) })}</p>
  );
}
