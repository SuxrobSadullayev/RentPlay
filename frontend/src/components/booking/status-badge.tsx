"use client";

import { useI18n } from "@/i18n/dictionary-provider";
import { statusTone, type BookingStatus } from "@/lib/bookings";
import { cn } from "@/lib/utils";

const TONES = {
  wait: "bg-amber-50 text-amber-700 ring-amber-200",
  ok: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  closed: "bg-slate-100 text-slate-600 ring-slate-200",
  problem: "bg-rose-50 text-rose-700 ring-rose-200",
} as const;

export function StatusBadge({ status, className }: { status: BookingStatus; className?: string }) {
  const { dict } = useI18n();
  return (
    <span className={cn("inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1", TONES[statusTone(status)], className)}>
      {dict.bookings.statuses[status]}
    </span>
  );
}
