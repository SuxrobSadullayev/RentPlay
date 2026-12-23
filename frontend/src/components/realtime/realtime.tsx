"use client";

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { localePath } from "@/i18n/paths";
import { backendUrl, request } from "@/lib/api/browser";
import { ApiError } from "@/lib/api/errors";
import {
  appendToThread,
  chatKeys,
  listWithMessage,
  parseEvent,
  patchListConversation,
  patchThreadConversation,
  reconnectDelay,
  wsUrl,
  type Conversation,
  type ConversationList,
  type RealtimeEvent,
  type Thread,
} from "@/lib/chat";
import { localizeNotification, notificationKeys, notificationPath } from "@/lib/notifications";

/**
 * Real vaqt ulanishi (chat va bildirishnomalar) — bitta WebSocket butun sayt uchun.
 *
 * Header'da, faqat kirgan foydalanuvchi uchun render bo'ladi: chiqilganda komponent yo'qoladi va ulanish yopiladi.
 * Kelgan hodisalar to'g'ridan-to'g'ri TanStack Query keshiga yoziladi — chat oynasi, ro'yxat va qo'ng'iroqcha
 * WebSocket haqida hech narsa bilmaydi, ular faqat keshni ko'rsatadi.
 *
 * Kirish: access token httpOnly cookie'da, JavaScript uni ko'rmaydi. Shuning uchun avval o'z serverimizdan
 * 60 soniyalik chipta olinadi (`POST /auth/ws-ticket`, BFF cookie'dagi tokenni qo'shadi) va u birinchi xabarda yuboriladi.
 * Ulanish uzilsa — kutib (1, 2, 4 … 30 s) qayta ulanadi va o'tkazib yuborilganlarni REST orqali qayta so'raydi.
 */
export type RealtimeStatus = "connecting" | "online" | "offline";

// ---- kichik global holat: ulanish holati va hozir ochiq turgan suhbat

let status: RealtimeStatus = "connecting";
let activeConversation: string | null = null;
const listeners = new Set<() => void>();

function setStatus(next: RealtimeStatus) {
  if (status === next) return;
  status = next;
  listeners.forEach((l) => l());
}

export function useRealtimeStatus(): RealtimeStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
    () => "connecting",
  );
}

/** Chat oynasi ochiq suhbatni belgilaydi: unga kelgan xabar "o'qilmagan" deb sanalmaydi va toast chiqmaydi. */
export function setActiveConversation(id: string | null) {
  activeConversation = id;
}

const PING_MS = 25_000;

export function RealtimeConnector({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { locale, dict } = useI18n();
  // Hodisa ishlovchisi eng yangi til/router bilan ishlashi uchun ref (ulanish qayta ochilmaydi).
  const handlerRef = useRef<(e: RealtimeEvent) => void>(() => {});

  useEffect(() => {
    handlerRef.current = (event) =>
      handleEvent(event, queryClient, userId, {
        onMessage: (name, conversationId) =>
          toast(formatMessage(dict.chat.newMessage, { name }), {
            action: { label: dict.chat.open, onClick: () => router.push(localePath(locale, `/messages/${conversationId}`)) },
          }),
        onNotification: (n) => {
          const text = localizeNotification(n, dict.notifications.types);
          const path = notificationPath(n);
          toast(text.title, {
            description: text.body,
            action: path ? { label: dict.chat.open, onClick: () => router.push(localePath(locale, path)) } : undefined,
          });
        },
      });
  }, [queryClient, userId, router, locale, dict]);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let stopped = false;
    let attempt = 0;
    let everConnected = false;
    let fetchingTicket = false; // chipta so'ralayotganda ikkinchi ulanish boshlanmasin
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let pingTimer: ReturnType<typeof setInterval> | undefined;

    const schedule = () => {
      if (stopped) return;
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => void connect(), reconnectDelay(attempt));
      attempt += 1;
    };

    const connect = async () => {
      if (stopped || fetchingTicket || (ws && ws.readyState <= WebSocket.OPEN)) return;
      setStatus(everConnected ? "offline" : "connecting");
      let ticket: string;
      fetchingTicket = true;
      try {
        ticket = (await request<{ ticket: string }>(backendUrl("/auth/ws-ticket"), { method: "POST" })).ticket;
      } catch (error) {
        fetchingTicket = false;
        // Sessiya tugagan — qayta urinish befoyda (sahifa keyingi o'tishda login'ga yo'naltiradi).
        if (error instanceof ApiError && error.status === 401) {
          setStatus("offline");
          return;
        }
        schedule();
        return;
      }
      fetchingTicket = false;
      if (stopped) return;

      const socket = new WebSocket(wsUrl(window.location));
      ws = socket;
      socket.onopen = () => socket.send(JSON.stringify({ type: "auth", ticket }));
      socket.onmessage = (e) => {
        const event = parseEvent(e.data);
        if (!event) return;
        if (event.type === "ready") {
          attempt = 0;
          setStatus("online");
          // Uzilish paytida kelgan xabar va bildirishnomalarni REST'dan olamiz (backend — haqiqat manbai).
          if (everConnected) catchUp(queryClient);
          everConnected = true;
          clearInterval(pingTimer);
          // Proksi va NAT'lar jim ulanishni uzib qo'ymasligi uchun.
          pingTimer = setInterval(() => {
            if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: "ping" }));
          }, PING_MS);
          return;
        }
        handlerRef.current(event);
      };
      socket.onclose = () => {
        clearInterval(pingTimer);
        if (ws === socket) ws = null;
        if (stopped) return;
        setStatus("offline");
        schedule();
      };
    };

    // Internet qaytganda yoki tab qayta ochilganda — kutmasdan ulanamiz.
    const wake = () => {
      if (stopped || ws || fetchingTicket) return;
      attempt = 0;
      clearTimeout(retryTimer);
      void connect();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") wake();
    };
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", onVisible);
    void connect();

    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      clearInterval(pingTimer);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", onVisible);
      ws?.close();
      setStatus("connecting");
    };
  }, [queryClient]);

  return null;
}

type Notify = {
  onMessage: (otherName: string, conversationId: string) => void;
  onNotification: (n: Extract<RealtimeEvent, { type: "notification" }>["notification"]) => void;
};

function handleEvent(event: RealtimeEvent, qc: QueryClient, me: string, notify: Notify) {
  switch (event.type) {
    case "message": {
      const m = event.message;
      qc.setQueryData<Thread>(chatKeys.thread(m.conversation_id), (t) => (t ? appendToThread(t, m) : t));
      const list = qc.getQueryData<ConversationList>(chatKeys.list);
      const next = list ? listWithMessage(list, m, me, activeConversation) : null;
      if (next) qc.setQueryData(chatKeys.list, next);
      else void qc.invalidateQueries({ queryKey: chatKeys.list });
      if (m.sender_id !== me && m.conversation_id !== activeConversation) {
        const conv = list?.pages.flatMap((p) => p.items).find((c) => c.id === m.conversation_id);
        notify.onMessage(conv?.other_party.first_name ?? "RentPlay", m.conversation_id);
      }
      return;
    }
    case "read": {
      const bump = (c: Conversation): Conversation => ({ ...c, other_last_read_seq: Math.max(c.other_last_read_seq, event.seq) });
      qc.setQueryData<Thread>(chatKeys.thread(event.conversation_id), (t) => (t ? patchThreadConversation(t, bump) : t));
      qc.setQueryData<ConversationList>(chatKeys.list, (l) => (l ? patchListConversation(l, event.conversation_id, bump) : l));
      return;
    }
    case "notification": {
      void qc.invalidateQueries({ queryKey: notificationKeys.all });
      // Bron holati o'zgardi — ochiq bron sahifasi, ro'yxatlar va chat (yozish mumkinmi) yangilansin.
      if (event.notification.booking_id) {
        void qc.invalidateQueries({ queryKey: ["booking", event.notification.booking_id] });
        void qc.invalidateQueries({ queryKey: ["bookings"] });
        void qc.invalidateQueries({ queryKey: chatKeys.list });
        void qc.invalidateQueries({ queryKey: ["conversation"] });
      }
      notify.onNotification(event.notification);
      return;
    }
    default:
      return;
  }
}

function catchUp(qc: QueryClient) {
  void qc.invalidateQueries({ queryKey: chatKeys.list });
  void qc.invalidateQueries({ queryKey: ["conversation"] });
  void qc.invalidateQueries({ queryKey: notificationKeys.all });
}
