"use client";

import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMonth } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { busyDaySet } from "./busy-days";

const WEEKDAYS = {
  uz: ["Du", "Se", "Ch", "Pa", "Ju", "Sh", "Ya"],
  ru: ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"],
} as const;
/** Backend'dan ~4 oylik band kunlar keladi — shundan uzoqqa varaqlatmaymiz. */
const MAX_OFFSET = 3;

/**
 * Bo'sh/band kunlar kalendari (TZ 6.6, 9.3). Faqat ko'rsatadi: nima sababdan band ekanligi
 * (bron yoki egasining dam olishi) ochiq API'da yo'q — bu egasining shaxsiy ma'lumoti.
 */
export function AvailabilityCalendar({ busy, today }: { busy: { start_date: string; end_date: string }[]; today: string }) {
  const { locale, dict } = useI18n();
  const t = dict.listingPage;
  const busyDays = useMemo(() => busyDaySet(busy), [busy]);
  const [offset, setOffset] = useState(0);
  const [y, m] = today.split("-").map(Number);

  const months = [0, 1].map((i) => {
    const d = new Date(Date.UTC(y, m - 1 + offset + i, 1));
    return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
  });

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <button
          type="button"
          aria-label={t.prevMonth}
          disabled={offset === 0}
          onClick={() => setOffset((o) => o - 1)}
          className="flex size-9 items-center justify-center rounded-full border bg-white transition hover:bg-muted disabled:opacity-30"
        >
          <ChevronLeftIcon className="size-4" />
        </button>
        <div className="flex gap-4 text-xs text-muted-foreground">
          <Legend className="bg-white ring-1 ring-border" label={t.free} />
          <Legend className="bg-rose-100 ring-1 ring-rose-200" label={t.busy} />
        </div>
        <button
          type="button"
          aria-label={t.nextMonth}
          disabled={offset >= MAX_OFFSET}
          onClick={() => setOffset((o) => o + 1)}
          className="flex size-9 items-center justify-center rounded-full border bg-white transition hover:bg-muted disabled:opacity-30"
        >
          <ChevronRightIcon className="size-4" />
        </button>
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        {months.map(({ year, month }) => (
          <Month key={`${year}-${month}`} year={year} month={month} today={today} busy={busyDays} weekdays={WEEKDAYS[locale]}
            title={formatMonth(year, month, locale)} labels={{ busy: t.busy, past: t.past, free: t.free }} />
        ))}
      </div>
    </div>
  );
}

function Month({ year, month, today, busy, weekdays, title, labels }: {
  year: number; month: number; today: string; busy: Set<string>; weekdays: readonly string[]; title: string;
  labels: { busy: string; past: string; free: string };
}) {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  // Hafta dushanbadan boshlanadi (O'zbekistonda shunday).
  const lead = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const pad = (n: number) => String(n).padStart(2, "0");

  return (
    <div>
      <p className="mb-2 text-center text-sm font-semibold">{title}</p>
      <div className="grid grid-cols-7 gap-1 text-center text-xs">
        {weekdays.map((w) => (
          <span key={w} className="py-1 text-muted-foreground">{w}</span>
        ))}
        {Array.from({ length: lead }, (_, i) => <span key={`e${i}`} />)}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const iso = `${year}-${pad(month)}-${pad(i + 1)}`;
          const past = iso < today;
          const isBusy = busy.has(iso);
          return (
            <span
              key={iso}
              title={past ? labels.past : isBusy ? labels.busy : labels.free}
              className={cn(
                "flex aspect-square items-center justify-center rounded-lg",
                past && "text-muted-foreground/40",
                !past && isBusy && "bg-rose-100 text-rose-700 line-through",
                !past && !isBusy && "bg-white font-medium ring-1 ring-border",
                iso === today && "ring-2 ring-primary",
              )}
            >
              {i + 1}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={cn("size-3 rounded", className)} aria-hidden />
      {label}
    </span>
  );
}
