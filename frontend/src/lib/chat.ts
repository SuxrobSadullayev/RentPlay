import type { InfiniteData } from "@tanstack/react-query";
import type { components } from "@/lib/api/schema";
import type { BookingStatus } from "@/lib/bookings";
import { tashkentDay } from "@/lib/dates";

/**
 * Chat (TZ 13) — sof funksiyalar: kesh bilan ishlash, o'qildi belgilari, kun ajratgichlari.
 *
 * Asosiy qoida (backend `messaging/hub.py`): xabar REST orqali yuboriladi va bazaga yoziladi —
 * yagona haqiqat manbai. WebSocket faqat "yangi xabar keldi" deb BILDIRADI. Shuning uchun bitta xabar
 * ikki yo'l bilan kelishi mumkin (o'zim yuborganimda — REST javobi VA WebSocket), va hamma joyda
 * xabarlar `seq` bo'yicha birlashtiriladi: takrorlanmaydi, tartib buzilmaydi.
 */
export type Conversation = components["schemas"]["ConversationOut"];
export type Message = components["schemas"]["MessageOut"];
export type MessagesPage = components["schemas"]["MessagesPage"];
export type ConversationsPage = components["schemas"]["Page_ConversationOut_"];
export type Thread = InfiniteData<MessagesPage, number | null>;
export type ConversationList = InfiniteData<ConversationsPage, number>;

export const CHAT_LIMITS = { bodyMax: 2000, captionMax: 500, reportMin: 3, reportMax: 500, pageSize: 30, listSize: 30 };

export const chatKeys = {
  list: ["conversations"] as const,
  thread: (id: string) => ["conversation", id] as const,
};

/** Ikki ro'yxatni `seq` bo'yicha birlashtiradi (takrorlarsiz, eskisi oldin). */
export function mergeMessages(a: readonly Message[], b: readonly Message[]): Message[] {
  const bySeq = new Map<number, Message>();
  for (const m of a) bySeq.set(m.seq, m);
  for (const m of b) bySeq.set(m.seq, m);
  return [...bySeq.values()].sort((x, y) => x.seq - y.seq);
}

/** Sahifalar eng yangisidan boshlab keladi (`pages[0]` — oxirgi xabarlar). Ekranda — eskisi tepada. */
export function threadMessages(thread: Thread | undefined): Message[] {
  if (!thread) return [];
  return thread.pages.reduceRight<Message[]>((all, page) => mergeMessages(all, page.items), []);
}

/** Yangi xabarni (REST javobi yoki WebSocket) eng yangi sahifaga qo'shadi. */
export function appendToThread(thread: Thread, message: Message): Thread {
  const [first, ...rest] = thread.pages;
  if (!first) return thread;
  return { ...thread, pages: [{ ...first, items: mergeMessages(first.items, [message]) }, ...rest] };
}

type ConversationPatch = (c: Conversation) => Conversation;

/** Suhbat sarlavhasini (o'qildi raqamlari va h.k.) barcha sahifalarda yangilaydi. */
export function patchThreadConversation(thread: Thread, patch: ConversationPatch): Thread {
  return { ...thread, pages: thread.pages.map((p) => ({ ...p, conversation: patch(p.conversation) })) };
}

/** Ro'yxatdagi bitta suhbatni yangilaydi (topilmasa — o'zgarishsiz). */
export function patchListConversation(list: ConversationList, id: string, patch: ConversationPatch): ConversationList {
  return {
    ...list,
    pages: list.pages.map((p) => ({ ...p, items: p.items.map((c) => (c.id === id ? patch(c) : c)) })),
  };
}

/**
 * Yangi xabar kelganda ro'yxat: oxirgi xabar, o'qilmaganlar soni va suhbat tepaga ko'tariladi.
 * Suhbat yuklangan sahifalarda yo'q bo'lsa — `null` (chaqiruvchi ro'yxatni qayta so'raydi).
 */
export function listWithMessage(
  list: ConversationList,
  message: Message,
  me: string,
  activeId: string | null,
): ConversationList | null {
  const all = list.pages.flatMap((p) => p.items);
  const current = all.find((c) => c.id === message.conversation_id);
  if (!current) return null;
  if (current.last_message && current.last_message.seq >= message.seq) return list; // allaqachon bor
  const mine = message.sender_id === me;
  const updated: Conversation = {
    ...current,
    last_message: message,
    unread_count: mine || activeId === current.id ? current.unread_count : current.unread_count + 1,
    my_last_read_seq: mine ? message.seq : current.my_last_read_seq,
  };
  const [first, ...rest] = list.pages;
  return {
    ...list,
    pages: [
      { ...first, items: [updated, ...first.items.filter((c) => c.id !== current.id)] },
      ...rest.map((p) => ({ ...p, items: p.items.filter((c) => c.id !== current.id) })),
    ],
  };
}

export function totalUnread(list: ConversationList | undefined): number {
  return list?.pages.reduce((sum, p) => sum + p.items.reduce((s, c) => s + c.unread_count, 0), 0) ?? 0;
}

/** Mening xabarim: "read" (✓✓) — boshqa tomon o'qigan, "sent" (✓) — hali yo'q. Boshqaning xabari — null. */
export function receipt(message: Message, me: string, otherLastReadSeq: number): "read" | "sent" | null {
  if (message.sender_id !== me) return null;
  return message.seq <= otherLastReadSeq ? "read" : "sent";
}

/** Boshqa tomonning men hali o'qimagan eng so'nggi xabari (`/read` uchun), bo'lmasa null. */
export function lastUnreadSeq(messages: readonly Message[], me: string, myLastReadSeq: number): number | null {
  const last = messages.at(-1);
  if (!last || last.seq <= myLastReadSeq) return null;
  return messages.some((m) => m.seq > myLastReadSeq && m.sender_id !== me) ? last.seq : null;
}

export type ThreadItem = { kind: "day"; day: string } | { kind: "message"; message: Message };

/** Kun o'zgargan joyga ajratgich qo'yadi (Toshkent vaqti bo'yicha). */
export function withDaySeparators(messages: readonly Message[]): ThreadItem[] {
  const items: ThreadItem[] = [];
  let day: string | null = null;
  for (const message of messages) {
    const d = tashkentDay(message.created_at);
    if (d !== day) {
      items.push({ kind: "day", day: d });
      day = d;
    }
    items.push({ kind: "message", message });
  }
  return items;
}

/** To'lovgacha (backend `CONTACTS_VISIBLE`ga kirmagan holatlarda) chatdagi kontaktlar yashiriladi. */
const CONTACTS_VISIBLE: ReadonlySet<BookingStatus> = new Set<BookingStatus>([
  "PAID", "READY_FOR_HANDOVER", "ACTIVE", "RETURN_PENDING", "COMPLETED", "DISPUTED",
]);

export function contactsHidden(status: BookingStatus): boolean {
  return !CONTACTS_VISIBLE.has(status);
}

export type ComposerProblem = "empty" | "tooLong" | "captionTooLong" | null;

/** Yuborishdan oldin tekshiruv (backend: matn 1–2000, rasm izohi ≤500, bo'sh joylar kesiladi). */
export function composerProblem(text: string, hasImage: boolean): ComposerProblem {
  const body = text.trim();
  if (hasImage) return body.length > CHAT_LIMITS.captionMax ? "captionTooLong" : null;
  if (!body) return "empty";
  return body.length > CHAT_LIMITS.bodyMax ? "tooLong" : null;
}

/** WebSocket manzili saytning o'z domenida (dev'da Next rewrite, production'da nginx `/api/v1/ws`). */
export function wsUrl(location: { protocol: string; host: string }): string {
  return `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/api/v1/ws`;
}

/** Qayta ulanish kutishi: 1, 2, 4, 8, 16, 30, 30… soniya (+ tasodifiy 0–1 s, hamma bir paytda urilmasin). */
export function reconnectDelay(attempt: number, random: number = Math.random()): number {
  return Math.min(30_000, 1000 * 2 ** attempt) + Math.round(random * 1000);
}

/** WebSocket orqali keladigan hodisalar (backend `messaging/router.py`, `notifications/service.py`). */
export type RealtimeEvent =
  | { type: "ready" }
  | { type: "pong" }
  | { type: "message"; message: Message }
  | { type: "read"; conversation_id: string; seq: number }
  | {
      type: "notification";
      notification: { id: string; type: string; title: string; body: string; booking_id: string | null };
    };

/** Kelgan matnni tekshirib, tanish hodisaga aylantiradi; noma'lum yoki buzuq bo'lsa — null. */
export function parseEvent(raw: unknown): RealtimeEvent | null {
  if (typeof raw !== "string") return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null || !("type" in data)) return null;
  const event = data as { type: unknown } & Record<string, unknown>;
  switch (event.type) {
    case "ready":
    case "pong":
      return { type: event.type };
    case "message":
      return typeof event.message === "object" && event.message !== null
        ? { type: "message", message: event.message as Message }
        : null;
    case "read":
      return typeof event.conversation_id === "string" && typeof event.seq === "number"
        ? { type: "read", conversation_id: event.conversation_id, seq: event.seq }
        : null;
    case "notification":
      return typeof event.notification === "object" && event.notification !== null
        ? { type: "notification", notification: event.notification as Extract<RealtimeEvent, { type: "notification" }>["notification"] }
        : null;
    default:
      return null;
  }
}
