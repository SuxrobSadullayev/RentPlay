"use client";

import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, CheckCheckIcon, CheckIcon, FlagIcon, InfoIcon, LockIcon, WifiOffIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { StatusBadge } from "@/components/booking/status-badge";
import { setActiveConversation, useRealtimeStatus } from "@/components/realtime/realtime";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";
import {
  CHAT_LIMITS,
  appendToThread,
  chatKeys,
  contactsHidden,
  lastUnreadSeq,
  listWithMessage,
  patchListConversation,
  patchThreadConversation,
  receipt,
  threadMessages,
  withDaySeparators,
  type ConversationList,
  type Message,
  type MessagesPage,
  type Thread,
} from "@/lib/chat";
import { addDays, formatDate, formatTime, todayInTashkent } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { Composer } from "./composer";
import { ReportDialog } from "./report-dialog";

/** Pastga shuncha pikseldan yaqin bo'lsa, yangi xabar kelganda pastga aylantiramiz (aks holda o'qishga xalaqit bermaymiz). */
const STICK_PX = 120;
/** WebSocket uzilgan paytda xabarlar shu oraliqda REST'dan so'raladi. */
const FALLBACK_POLL_MS = 15_000;

export function ChatThread({ conversationId, userId }: { conversationId: string; userId: string }) {
  const { locale, dict } = useI18n();
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const realtime = useRealtimeStatus();
  const [reporting, setReporting] = useState<string | null>(null);

  const query = useInfiniteQuery({
    queryKey: chatKeys.thread(conversationId),
    queryFn: ({ pageParam }) =>
      request<MessagesPage>(
        backendUrl(`/conversations/${conversationId}/messages?limit=${CHAT_LIMITS.pageSize}${pageParam ? `&before=${pageParam}` : ""}`),
      ),
    initialPageParam: null as number | null,
    // Keyingi sahifa — eskiroq xabarlar: shu sahifadagi eng eski xabardan oldingilari.
    getNextPageParam: (last) => (last.has_more ? (last.items[0]?.seq ?? null) : null),
    refetchInterval: realtime === "online" ? false : FALLBACK_POLL_MS,
    retry: false,
  });

  const messages = threadMessages(query.data);
  const conversation = query.data?.pages[0]?.conversation;

  // Ochiq suhbat: unga kelgan xabar o'qilmagan deb sanalmaydi va toast chiqmaydi.
  useEffect(() => {
    setActiveConversation(conversationId);
    return () => setActiveConversation(null);
  }, [conversationId]);

  // ---- o'qildi: ekranda ko'rinib turgan bo'lsa, boshqa tomonning yangi xabarlarini o'qilgan deb belgilaymiz
  const markRead = useMutation({
    mutationFn: (seq: number) =>
      request<{ last_read_seq: number }>(backendUrl(`/conversations/${conversationId}/read`), { method: "POST", json: { up_to_seq: seq } }),
    onSuccess: ({ last_read_seq }) => {
      const bump = <T extends { my_last_read_seq: number }>(c: T) => ({ ...c, my_last_read_seq: Math.max(c.my_last_read_seq, last_read_seq) });
      queryClient.setQueryData<Thread>(chatKeys.thread(conversationId), (t) => (t ? patchThreadConversation(t, bump) : t));
      queryClient.setQueryData<ConversationList>(chatKeys.list, (l) =>
        l ? patchListConversation(l, conversationId, (c) => ({ ...bump(c), unread_count: 0 })) : l,
      );
    },
  });
  const unreadSeq = conversation ? lastUnreadSeq(messages, userId, conversation.my_last_read_seq) : null;
  const { mutate: markReadMutate } = markRead;
  useEffect(() => {
    if (unreadSeq === null) return;
    const run = () => {
      if (document.visibilityState === "visible") markReadMutate(unreadSeq);
    };
    run();
    document.addEventListener("visibilitychange", run);
    return () => document.removeEventListener("visibilitychange", run);
  }, [unreadSeq, markReadMutate]);

  // ---- aylantirish: ochilganda pastda; yangi xabar — pastda bo'lsak; eski sahifa yuklansa — joyida qolamiz
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const heightBeforeOlder = useRef<number | null>(null);
  const lastSeq = messages.at(-1)?.seq ?? 0;
  const firstSeq = messages[0]?.seq ?? 0;
  const lastMine = messages.at(-1)?.sender_id === userId;

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (heightBeforeOlder.current !== null) {
      el.scrollTop += el.scrollHeight - heightBeforeOlder.current;
      heightBeforeOlder.current = null;
      return;
    }
    if (stick.current || lastMine) el.scrollTop = el.scrollHeight;
  }, [lastSeq, firstSeq, lastMine]);

  const loadOlder = () => {
    if (scroller.current) heightBeforeOlder.current = scroller.current.scrollHeight;
    void query.fetchNextPage();
  };

  const onSent = (message: Message) => {
    stick.current = true;
    queryClient.setQueryData<Thread>(chatKeys.thread(conversationId), (t) => (t ? appendToThread(t, message) : t));
    const list = queryClient.getQueryData<ConversationList>(chatKeys.list);
    const next = list ? listWithMessage(list, message, userId, conversationId) : null;
    if (next) queryClient.setQueryData(chatKeys.list, next);
    else void queryClient.invalidateQueries({ queryKey: chatKeys.list });
  };

  if (query.isPending) {
    return (
      <div className="flex flex-1 flex-col gap-3 p-5">
        <Skeleton className="h-12 rounded-2xl" />
        <Skeleton className="ml-auto h-10 w-2/3 rounded-2xl" />
        <Skeleton className="h-10 w-1/2 rounded-2xl" />
      </div>
    );
  }
  if (query.isError || !conversation) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm text-destructive">{errorMessage(query.error)}</p>
        <Link href={localePath(locale, "/messages")} className={buttonVariants({ variant: "secondary" })}>
          {dict.chat.back}
        </Link>
      </div>
    );
  }

  const today = todayInTashkent();
  const dayLabel = (day: string) =>
    day === today ? dict.chat.today : day === addDays(today, -1) ? dict.chat.yesterday : formatDate(`${day}T12:00:00+05:00`, locale);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b px-3 py-3 sm:px-5">
        <Link
          href={localePath(locale, "/messages")}
          aria-label={dict.chat.back}
          className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "md:hidden")}
        >
          <ArrowLeftIcon />
        </Link>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 font-semibold text-primary" aria-hidden>
          {conversation.other_party.first_name[0]?.toUpperCase() ?? "?"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{conversation.other_party.first_name}</p>
          <p className="truncate text-xs text-muted-foreground">{conversation.listing_title}</p>
        </div>
        <StatusBadge status={conversation.booking_status} className="hidden sm:inline-flex" />
        <Link
          href={localePath(locale, `/bookings/${conversation.booking_id}`)}
          className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "shrink-0")}
        >
          {dict.chat.openBooking}
        </Link>
      </header>

      {realtime === "offline" && (
        <p className="flex items-center gap-2 bg-amber-50 px-5 py-2 text-xs text-amber-800">
          <WifiOffIcon className="size-3.5" aria-hidden />
          {dict.chat.offline}
        </p>
      )}

      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_PX;
        }}
        className="min-h-0 flex-1 overflow-y-auto bg-muted/30 px-3 py-4 sm:px-5"
      >
        {conversation.can_write && contactsHidden(conversation.booking_status) && (
          <p className="mx-auto mb-4 flex max-w-lg items-start gap-2 rounded-2xl bg-primary/5 px-4 py-3 text-xs text-primary">
            <InfoIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {dict.chat.contactsHint}
          </p>
        )}
        {query.hasNextPage && (
          <div className="mb-3 text-center">
            <Button variant="secondary" size="sm" disabled={query.isFetchingNextPage} onClick={loadOlder}>
              {dict.chat.loadOlder}
            </Button>
          </div>
        )}
        {messages.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">{dict.chat.noMessages}</p>}
        {/* role="log" — ekran o'quvchilar yangi xabarlarni o'qib beradi (chat uchun mo'ljallangan rol). <ol>ning o'z
            roli (ro'yxat) saqlanishi uchun u o'rab turgan elementda. */}
        <div role="log">
          <ol className="flex flex-col gap-1.5">
            {withDaySeparators(messages).map((item) =>
              item.kind === "day" ? (
                <li key={`d-${item.day}`} className="my-3 text-center">
                  <span className="rounded-full bg-white px-3 py-1 text-xs text-muted-foreground shadow-sm">{dayLabel(item.day)}</span>
                </li>
              ) : (
                <MessageBubble
                  key={item.message.id}
                  message={item.message}
                  state={receipt(item.message, userId, conversation.other_last_read_seq)}
                  mine={item.message.sender_id === userId}
                  onReport={() => setReporting(item.message.id)}
                  onImageLoad={() => {
                    if (stick.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight;
                  }}
                />
              ),
            )}
          </ol>
        </div>
      </div>

      {conversation.can_write ? (
        <Composer conversationId={conversationId} onSent={onSent} />
      ) : (
        <p className="flex items-center justify-center gap-2 border-t px-5 py-4 text-sm text-muted-foreground">
          <LockIcon className="size-4" aria-hidden />
          {dict.chat.closed}
        </p>
      )}

      <ReportDialog messageId={reporting} onClose={() => setReporting(null)} />
    </div>
  );
}

function MessageBubble({
  message: m,
  state,
  mine,
  onReport,
  onImageLoad,
}: {
  message: Message;
  state: "read" | "sent" | null;
  mine: boolean;
  onReport: () => void;
  onImageLoad: () => void;
}) {
  const { dict } = useI18n();
  // Tizim xabari (yuboruvchisiz) — o'rtada, kulrang.
  if (m.sender_id === null) {
    return <li className="my-2 text-center text-xs text-muted-foreground">{m.body}</li>;
  }
  return (
    <li className={cn("group flex items-end gap-1", mine ? "justify-end" : "justify-start")}>
      {mine || (
        <span className="order-last">
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={dict.chat.report}
            title={dict.chat.report}
            onClick={onReport}
            className="text-muted-foreground opacity-100 focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
          >
            <FlagIcon />
          </Button>
        </span>
      )}
      <div
        className={cn(
          "max-w-[80%] rounded-2xl px-3.5 py-2 text-sm shadow-sm sm:max-w-[70%]",
          mine ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md border bg-white",
        )}
      >
        {m.image && (
          <a href={m.image.url} target="_blank" rel="noopener noreferrer" className="mb-1 block">
            {/* Imzolangan, 1 soatlik havola — next/image keshlamasin, shuning uchun oddiy <img>. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={m.image.url}
              width={m.image.width}
              height={m.image.height}
              alt={dict.chat.photo}
              loading="lazy"
              onLoad={onImageLoad}
              className="h-auto max-h-72 w-auto max-w-full rounded-xl"
            />
          </a>
        )}
        {m.body && <p className="break-words whitespace-pre-wrap">{m.body}</p>}
        {m.was_masked && (
          <p className={cn("mt-1 flex items-center gap-1 text-[0.7rem]", mine ? "text-blue-50" : "text-muted-foreground")}>
            <LockIcon className="size-3" aria-hidden />
            {dict.chat.masked}
          </p>
        )}
        <p className={cn("mt-0.5 flex items-center justify-end gap-1 text-[0.7rem]", mine ? "text-blue-50" : "text-muted-foreground")}>
          <time dateTime={m.created_at}>{formatTime(m.created_at)}</time>
          {state === "read" && <CheckCheckIcon className="size-3.5" aria-label={dict.chat.read} />}
          {state === "sent" && <CheckIcon className="size-3.5" aria-label={dict.chat.sent} />}
        </p>
      </div>
    </li>
  );
}
