import type { ReactNode } from "react";

/** Bo'sh holat (natija yo'q): ramkali oq blok, kulrang belgi, qalin sarlavha va izoh. */
export function EmptyState({ icon, title, text, children }: { icon: ReactNode; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border bg-white px-6 py-12 text-center shadow-sm">
      <span className="mb-2 flex size-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground [&_svg]:size-6" aria-hidden>
        {icon}
      </span>
      <p className="font-semibold">{title}</p>
      <p className="max-w-md text-sm text-muted-foreground">{text}</p>
      {children}
    </div>
  );
}
