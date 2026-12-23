import { describe, expect, it } from "vitest";
import {
  appendToThread,
  composerProblem,
  contactsHidden,
  lastUnreadSeq,
  listWithMessage,
  mergeMessages,
  parseEvent,
  receipt,
  reconnectDelay,
  threadMessages,
  totalUnread,
  withDaySeparators,
  wsUrl,
  type Conversation,
  type ConversationList,
  type Message,
  type Thread,
} from "./chat";

const ME = "me";
const OTHER = "other";

function msg(seq: number, sender: string | null = OTHER, created_at = "2026-12-23T10:00:00Z"): Message {
  return { id: `m${seq}`, seq, conversation_id: "c1", sender_id: sender, body: `#${seq}`, was_masked: false, image: null, created_at };
}

function conv(id: string, patch: Partial<Conversation> = {}): Conversation {
  return {
    id, booking_id: `b-${id}`, booking_status: "PAID", listing_title: "PS5", other_party: { id: OTHER, first_name: "Jasur" },
    last_message: null, unread_count: 0, my_last_read_seq: 0, other_last_read_seq: 0, can_write: true, ...patch,
  };
}

function list(...pages: Conversation[][]): ConversationList {
  return { pages: pages.map((items, i) => ({ items, total: 99, limit: 30, offset: i * 30 })), pageParams: pages.map((_, i) => i * 30) };
}

function thread(...pages: Message[][]): Thread {
  return {
    pages: pages.map((items) => ({ conversation: conv("c1"), items, has_more: false })),
    pageParams: pages.map((p, i) => (i === 0 ? null : p.at(-1)!.seq + 1)),
  };
}

describe("mergeMessages / threadMessages / appendToThread", () => {
  it("seq bo'yicha birlashtiradi, takrorlamaydi", () => {
    expect(mergeMessages([msg(3), msg(1)], [msg(2), msg(3)]).map((m) => m.seq)).toEqual([1, 2, 3]);
  });

  it("sahifalar (yangisi birinchi) ekranda eskisidan yangisiga", () => {
    expect(threadMessages(thread([msg(4), msg(5)], [msg(1), msg(2), msg(3)])).map((m) => m.seq)).toEqual([1, 2, 3, 4, 5]);
    expect(threadMessages(undefined)).toEqual([]);
  });

  it("REST javobi va WebSocket bir xil xabarni ikki marta olib kelsa ham bitta", () => {
    const once = appendToThread(thread([msg(1)]), msg(2, ME));
    const twice = appendToThread(once, msg(2, ME));
    expect(threadMessages(twice).map((m) => m.seq)).toEqual([1, 2]);
  });
});

describe("listWithMessage", () => {
  it("suhbatni tepaga ko'taradi va o'qilmaganni oshiradi", () => {
    const next = listWithMessage(list([conv("a"), conv("c1")]), msg(7), ME, null)!;
    expect(next.pages[0].items.map((c) => c.id)).toEqual(["c1", "a"]);
    expect(next.pages[0].items[0].unread_count).toBe(1);
    expect(next.pages[0].items[0].last_message?.seq).toBe(7);
  });

  it("o'z xabarim yoki ochiq suhbat — o'qilmagan oshmaydi", () => {
    expect(listWithMessage(list([conv("c1")]), msg(7, ME), ME, null)!.pages[0].items[0]).toMatchObject({ unread_count: 0, my_last_read_seq: 7 });
    expect(listWithMessage(list([conv("c1")]), msg(7), ME, "c1")!.pages[0].items[0].unread_count).toBe(0);
  });

  it("keyingi sahifadagi suhbat birinchi sahifaga ko'chadi, eski xabar qayta sanalmaydi", () => {
    const next = listWithMessage(list([conv("a")], [conv("c1")]), msg(3), ME, null)!;
    expect(next.pages[0].items.map((c) => c.id)).toEqual(["c1", "a"]);
    expect(next.pages[1].items).toEqual([]);
    expect(listWithMessage(next, msg(3), ME, null)).toBe(next);
  });

  it("yuklanmagan suhbat — null (ro'yxat qayta so'raladi)", () => {
    expect(listWithMessage(list([conv("a")]), msg(1), ME, null)).toBeNull();
  });

  it("totalUnread barcha sahifalarni qo'shadi", () => {
    expect(totalUnread(list([conv("a", { unread_count: 2 })], [conv("b", { unread_count: 3 })]))).toBe(5);
    expect(totalUnread(undefined)).toBe(0);
  });
});

describe("o'qildi belgilari", () => {
  it("receipt", () => {
    expect(receipt(msg(5, ME), ME, 5)).toBe("read");
    expect(receipt(msg(6, ME), ME, 5)).toBe("sent");
    expect(receipt(msg(6), ME, 5)).toBeNull();
  });

  it("lastUnreadSeq faqat boshqaning yangi xabari bo'lsa", () => {
    expect(lastUnreadSeq([msg(1), msg(2)], ME, 0)).toBe(2);
    expect(lastUnreadSeq([msg(1), msg(2)], ME, 2)).toBeNull();
    expect(lastUnreadSeq([msg(1), msg(2, ME)], ME, 1)).toBeNull();
    expect(lastUnreadSeq([msg(1), msg(2), msg(3, ME)], ME, 1)).toBe(3);
    expect(lastUnreadSeq([], ME, 0)).toBeNull();
  });
});

describe("withDaySeparators", () => {
  it("Toshkent vaqti bo'yicha kun almashganda ajratadi", () => {
    // 18:59Z = 23:59 Toshkent, 19:01Z = ertasi 00:01.
    const items = withDaySeparators([msg(1, OTHER, "2026-12-23T18:59:00Z"), msg(2, OTHER, "2026-12-23T19:01:00Z"), msg(3, OTHER, "2026-12-23T20:00:00Z")]);
    expect(items.map((i) => (i.kind === "day" ? i.day : i.message.seq))).toEqual(["2026-12-23", 1, "2026-12-24", 2, 3]);
  });
});

describe("yordamchilar", () => {
  it("contactsHidden to'lovgacha", () => {
    expect(contactsHidden("PENDING_HOST")).toBe(true);
    expect(contactsHidden("AWAITING_PAYMENT")).toBe(true);
    expect(contactsHidden("PAID")).toBe(false);
    expect(contactsHidden("DISPUTED")).toBe(false);
  });

  it("composerProblem", () => {
    expect(composerProblem("   ", false)).toBe("empty");
    expect(composerProblem("   ", true)).toBeNull();
    expect(composerProblem("a".repeat(2000), false)).toBeNull();
    expect(composerProblem("a".repeat(2001), false)).toBe("tooLong");
    expect(composerProblem("a".repeat(501), true)).toBe("captionTooLong");
  });

  it("wsUrl va reconnectDelay", () => {
    expect(wsUrl({ protocol: "https:", host: "rentplay.uz" })).toBe("wss://rentplay.uz/api/v1/ws");
    expect(wsUrl({ protocol: "http:", host: "localhost:3000" })).toBe("ws://localhost:3000/api/v1/ws");
    expect([0, 1, 4, 5, 9].map((a) => reconnectDelay(a, 0))).toEqual([1000, 2000, 16000, 30000, 30000]);
    expect(reconnectDelay(0, 1)).toBe(2000);
  });

  it("parseEvent noma'lum va buzuq hodisalarni tashlab yuboradi", () => {
    expect(parseEvent('{"type":"ready"}')).toEqual({ type: "ready" });
    expect(parseEvent('{"type":"read","conversation_id":"c1","seq":4}')).toEqual({ type: "read", conversation_id: "c1", seq: 4 });
    expect(parseEvent('{"type":"read","conversation_id":"c1"}')).toBeNull();
    expect(parseEvent('{"type":"message"}')).toBeNull();
    expect(parseEvent('{"type":"boom"}')).toBeNull();
    expect(parseEvent("not json")).toBeNull();
    expect(parseEvent(42)).toBeNull();
  });
});
