"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { ImageIcon, MessagesSquareIcon } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";
import { CHAT_LIMITS, chatKeys, type Conversation, type ConversationsPage } from "@/lib/chat";
import { formatDay, formatTime, tashkentDay, todayInTashkent } from "@/lib/dates";
import { cn } from "@/lib/utils";

/** Suhbatlar ro'yxati (offset bo'yicha sahifalar). Header'dagi o'qilmaganlar soni ham shu keshdan olinadi. */
export function useConversations(enabled = true) {
  return useInfiniteQuery({
    queryKey: chatKeys.list,
    queryFn: ({ pageParam }) =>
      request<ConversationsPage>(backendUrl(`/conversations?limit=${CHAT_LIMITS.listSize}&offset=${pageParam}`)),
    initialPageParam: 0,
    getNextPageParam: (last) => {
      const next = last.offset + last.items.length;
      return next < last.total ? next : undefined;
    },
    enabled,
  });
}

export function ConversationList({ userId }: { userId: string }) {
  const { dict } = useI18n();
  const errorMessage = useErrorMessage();
  const params = useParams<{ id?: string }>();
  const query = useConversations();
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <h1 className="border-b px-5 py-4 text-lg font-bold">{dict.chat.title}</h1>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {query.isPending ? (
          <div className="flex flex-col gap-2 p-3">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 rounded-2xl" />)}
          </div>
        ) : query.isError ? (
          <p className="p-5 text-sm text-destructive">{errorMessage(query.error)}</p>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
            <MessagesSquareIcon className="size-8 text-muted-foreground" aria-hidden />
            <p className="font-semibold">{dict.chat.emptyTitle}</p>
            <p className="text-sm text-muted-foreground">{dict.chat.emptyText}</p>
          </div>
        ) : (
          <ul className="flex flex-col p-2">
            {items.map((c) => (
              <li key={c.id}>
                <ConversationRow conversation={c} me={userId} active={params.id === c.id} />
              </li>
            ))}
          </ul>
        )}
        {query.hasNextPage && (
          <div className="p-3 text-center">
            <Button variant="ghost" size="sm" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
              {dict.chat.loadMore}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

function ConversationRow({ conversation: c, me, active }: { conversation: Conversation; me: string; active: boolean }) {
  const { locale, dict } = useI18n();
  const last = c.last_message;
  const when = last
    ? tashkentDay(last.created_at) === todayInTashkent() ? formatTime(last.created_at) : formatDay(tashkentDay(last.created_at), locale)
    : null;
  const preview = last ? (
    <>
      {last.sender_id === me && <span>{dict.chat.you}: </span>}
      {last.image && <ImageIcon className="mr-1 inline size-3.5 align-[-2px]" aria-hidden />}
      {last.body ?? (last.image ? dict.chat.photo : "")}
    </>
  ) : (
    dict.chat.noMessages
  );

  return (
    <Link
      href={localePath(locale, `/messages/${c.id}`)}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-2xl px-3 py-3 transition hover:bg-muted",
        // Och ko'k fonda oddiy xira matn kontrasti yetmaydi (4.2:1) — tanlangan suhbatda to'qroq.
        active && "bg-primary/8 hover:bg-primary/10 [&_.text-muted-foreground]:text-slate-600",
      )}
    >
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary" aria-hidden>
        {c.other_party.first_name[0]?.toUpperCase() ?? "?"}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="truncate font-semibold">{c.other_party.first_name}</span>
          {when && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{when}</span>}
        </span>
        <span className="block truncate text-xs text-muted-foreground">{c.listing_title}</span>
        <span className="flex items-center gap-2">
          <span className={cn("truncate text-sm", c.unread_count > 0 ? "font-medium text-foreground" : "text-muted-foreground")}>
            {preview}
          </span>
          {c.unread_count > 0 && (
            <span className="ml-auto flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-[0.7rem] font-semibold text-primary-foreground">
              {c.unread_count > 99 ? "99+" : c.unread_count}
            </span>
          )}
        </span>
      </span>
    </Link>
  );
}
