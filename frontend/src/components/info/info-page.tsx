import type { ReactNode } from "react";

/** Ma'lumot sahifalari uchun umumiy ko'rinish: sarlavha, izoh, oq kartochka ichida matn. */
export function InfoPage({ title, lead, note, children }: { title: string; lead: string; note?: string; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-extrabold sm:text-4xl">{title}</h1>
      <p className="mt-2 text-muted-foreground">{lead}</p>
      {note && <p className="mt-4 rounded-2xl bg-accent px-4 py-3 text-sm text-accent-foreground">{note}</p>}
      <div className="mt-8 rounded-3xl border bg-white p-6 shadow-sm sm:p-8">{children}</div>
    </div>
  );
}
