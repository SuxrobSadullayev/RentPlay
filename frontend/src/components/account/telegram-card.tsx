"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2Icon, SendIcon } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { useErrorMessage } from "@/i18n/use-error-message";
import type { components } from "@/lib/api/schema";
import { backendUrl, request } from "@/lib/api/browser";
import { telegramBotName } from "@/lib/telegram";

type TelegramStatus = components["schemas"]["TelegramStatusOut"];
export const TELEGRAM_KEY = ["users", "me", "telegram"] as const;

/**
 * Telegram bot (TZ 15): ulangan bo'lsa tasdiqlash kodlari va bron xabarnomalari botga keladi. Ulash faqat botning
 * o'zida — «Raqamni yuborish» tugmasi raqam egasini Telegram tomonida tasdiqlaydi, sayt buni qila olmaydi. Shuning
 * uchun bot ochilgach (oyna fokusga qaytganda) holat qayta so'raladi.
 * Bot sozlanmagan bo'lsa (`available: false`), karta umuman ko'rsatilmaydi.
 */
export function TelegramCard() {
  const { dict } = useI18n();
  const t = dict.account.telegram;
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();

  const status = useQuery({
    queryKey: TELEGRAM_KEY,
    queryFn: () => request<TelegramStatus>(backendUrl("/users/me/telegram")),
    refetchOnWindowFocus: true,
  });

  const unlink = useMutation({
    mutationFn: () => request<void>(backendUrl("/users/me/telegram"), { method: "DELETE" }),
    onSuccess: () => {
      toast.success(t.disconnected);
      return queryClient.invalidateQueries({ queryKey: TELEGRAM_KEY });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  if (status.isSuccess && !status.data.available) return null;
  const bot = status.isSuccess ? telegramBotName(status.data.bot_url) : null;
  if (status.isSuccess && !bot) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t.title}</CardTitle>
        <CardDescription>
          {status.isSuccess && bot ? (status.data.linked ? formatMessage(t.linked, { bot }) : t.notLinked) : null}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {status.isPending ? (
          <Skeleton className="h-9 w-48" />
        ) : status.isError ? (
          <div className="flex items-center justify-between gap-3 text-sm">
            <p className="text-destructive">{errorMessage(status.error)}</p>
            <Button variant="outline" size="sm" onClick={() => void status.refetch()}>
              {dict.errors.retry}
            </Button>
          </div>
        ) : status.data.linked ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex items-center gap-1.5 text-sm font-medium text-emerald-700">
              <CheckCircle2Icon className="size-4" aria-hidden />
              {bot}
            </p>
            <Button variant="outline" size="sm" disabled={unlink.isPending} onClick={() => unlink.mutate()}>
              {t.disconnect}
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <a
              href={status.data.bot_url ?? undefined}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants()}
            >
              <SendIcon aria-hidden />
              {t.connect}
              <span className="sr-only"> {dict.auth.telegramNewTab}</span>
            </a>
            <Button variant="ghost" size="sm" onClick={() => void status.refetch()} disabled={status.isFetching}>
              {t.refresh}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
