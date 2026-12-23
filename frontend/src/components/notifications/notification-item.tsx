"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { backendUrl, request } from "@/lib/api/browser";
import { formatDateTime } from "@/lib/dates";
import { localizeNotification, notificationKeys, notificationPath, type Notification } from "@/lib/notifications";
import { cn } from "@/lib/utils";

/** Bildirishnomani o'qilgan deb belgilash va uning sahifasiga o'tish. */
export function useOpenNotification() {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { locale } = useI18n();
  const markRead = useMutation({
    mutationFn: (id: string) => request<void>(backendUrl(`/notifications/${id}/read`), { method: "POST" }),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
  });
  return (n: Notification) => {
    if (!n.read_at) markRead.mutate(n.id);
    const path = notificationPath(n);
    if (path) router.push(localePath(locale, path));
  };
}

export function useMarkAllRead() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => request<{ marked: number }>(backendUrl("/notifications/read-all"), { method: "POST" }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: notificationKeys.all }),
  });
}

/** Bildirishnoma matni (nuqta, sarlavha, matn, vaqt) — sahifadagi tugma ham, menyu bandi ham shuni ishlatadi. */
export function NotificationContent({ notification: n, compact }: { notification: Notification; compact?: boolean }) {
  const { locale, dict } = useI18n();
  const text = localizeNotification(n, dict.notifications.types);
  return (
    <>
      <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-primary")} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className={cn("block text-sm text-foreground", n.read_at ? "font-medium" : "font-semibold")}>{text.title}</span>
        <span className={cn("block text-sm text-muted-foreground", compact && "line-clamp-2")}>{text.body}</span>
        <time dateTime={n.created_at} className="mt-0.5 block text-xs text-muted-foreground">
          {formatDateTime(n.created_at, locale)}
        </time>
      </span>
    </>
  );
}

export function NotificationItem({ notification, onOpen }: { notification: Notification; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-start gap-3 rounded-2xl px-4 py-3 text-left transition hover:bg-muted"
    >
      <NotificationContent notification={notification} />
    </button>
  );
}
