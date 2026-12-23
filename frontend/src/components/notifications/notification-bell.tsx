"use client";

import { useQuery } from "@tanstack/react-query";
import { BellIcon, CheckCheckIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { backendUrl, request } from "@/lib/api/browser";
import { BELL_SIZE, notificationKeys, type NotificationsPage } from "@/lib/notifications";
import { CountBadge } from "./count-badge";
import { NotificationContent, useMarkAllRead, useOpenNotification } from "./notification-item";

/** Header'dagi qo'ng'iroqcha: o'qilmaganlar soni va oxirgi bildirishnomalar. Yangilari WebSocket orqali keladi. */
export function NotificationBell() {
  const { locale, dict } = useI18n();
  const router = useRouter();
  const open = useOpenNotification();
  const markAll = useMarkAllRead();
  const query = useQuery({
    queryKey: notificationKeys.latest,
    queryFn: () => request<NotificationsPage>(backendUrl(`/notifications?limit=${BELL_SIZE}`)),
  });
  const unread = query.data?.unread_count ?? 0;
  const items = query.data?.items ?? [];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-lg"
            className="relative rounded-full overlay:text-white overlay:hover:bg-white/15"
            aria-label={unread > 0 ? `${dict.notifications.title} (${unread})` : dict.notifications.title}
          />
        }
      >
        <BellIcon />
        <CountBadge count={unread} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-1.5">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center justify-between gap-2 text-sm font-semibold text-foreground">
            {dict.notifications.title}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        {items.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">{dict.notifications.emptyTitle}</p>
        ) : (
          <DropdownMenuGroup className="max-h-96 overflow-y-auto">
            {items.map((n) => (
              <DropdownMenuItem key={n.id} onClick={() => open(n)} className="items-start gap-3 rounded-xl px-2.5 py-2">
                <NotificationContent notification={n} compact />
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        )}
        <DropdownMenuSeparator />
        {unread > 0 && (
          <DropdownMenuItem disabled={markAll.isPending} onClick={() => markAll.mutate()}>
            <CheckCheckIcon />
            {dict.notifications.markAll}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => router.push(localePath(locale, "/notifications"))}>
          <BellIcon />
          {dict.notifications.seeAll}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
