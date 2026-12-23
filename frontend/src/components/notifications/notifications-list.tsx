"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { BellIcon, CheckCheckIcon } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";
import { NOTIFICATIONS_PAGE_SIZE, notificationKeys, type NotificationsPage } from "@/lib/notifications";
import { NotificationItem, useMarkAllRead, useOpenNotification } from "./notification-item";

/** Barcha bildirishnomalar sahifasi ("Yana ko'rsatish" bilan). */
export function NotificationsList() {
  const { dict } = useI18n();
  const errorMessage = useErrorMessage();
  const open = useOpenNotification();
  const markAll = useMarkAllRead();
  const query = useInfiniteQuery({
    queryKey: notificationKeys.page,
    queryFn: ({ pageParam }) =>
      request<NotificationsPage>(backendUrl(`/notifications?limit=${NOTIFICATIONS_PAGE_SIZE}&offset=${pageParam}`)),
    initialPageParam: 0,
    getNextPageParam: (last) => {
      const next = last.offset + last.items.length;
      return next < last.total ? next : undefined;
    },
  });

  if (query.isPending) return <Skeleton className="h-64 rounded-3xl" />;
  if (query.isError) return <p className="text-sm text-destructive">{errorMessage(query.error)}</p>;

  const items = query.data.pages.flatMap((p) => p.items);
  const unread = query.data.pages[0]?.unread_count ?? 0;
  if (items.length === 0) {
    return <EmptyState icon={<BellIcon />} title={dict.notifications.emptyTitle} text={dict.notifications.emptyText} />;
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{formatMessage(dict.notifications.unreadCount, { count: unread })}</p>
        {unread > 0 && (
          <Button variant="secondary" size="sm" disabled={markAll.isPending} onClick={() => markAll.mutate()}>
            <CheckCheckIcon />
            {dict.notifications.markAll}
          </Button>
        )}
      </div>
      <ul className="flex flex-col gap-1 rounded-3xl border bg-white p-2 shadow-sm">
        {items.map((n) => (
          <li key={n.id}>
            <NotificationItem notification={n} onOpen={() => open(n)} />
          </li>
        ))}
      </ul>
      {query.hasNextPage && (
        <Button variant="ghost" className="self-center" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
          {dict.notifications.loadMore}
        </Button>
      )}
    </div>
  );
}
