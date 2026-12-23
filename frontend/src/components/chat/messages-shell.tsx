import type { ReactNode } from "react";

/**
 * Xabarlar sahifasining ikki ustuni: chapda suhbatlar, o'ngda ochiq suhbat.
 * Telefonda bittasi ko'rinadi: suhbat ochiq bo'lsa — faqat u, aks holda — faqat ro'yxat.
 * Qaysi holat ekanini URL'dan (useParams) emas, CSS aniqlaydi: suhbat sahifasi `data-chat-open` belgisini
 * render qiladi, `has-[...]` variantlari unga qaraydi. Shunda layout oldindan (prerender) tayyorlanadi.
 * Ro'yxat layout'da turadi, shuning uchun suhbatdan suhbatga o'tganda qayta yuklanmaydi.
 */
export function MessagesShell({ list, children }: { list: ReactNode; children: ReactNode }) {
  return (
    <div className="group/shell mx-auto flex h-[calc(100dvh-4rem)] min-h-[30rem] w-full max-w-6xl gap-4 px-2 py-3 sm:px-6 sm:py-6">
      <aside className="flex w-full shrink-0 flex-col overflow-hidden rounded-3xl border bg-white shadow-sm md:w-80 max-md:group-has-[[data-chat-open]]/shell:hidden">
        {list}
      </aside>
      <section className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-3xl border bg-white shadow-sm max-md:not-has-[[data-chat-open]]:hidden">
        {children}
      </section>
    </div>
  );
}
