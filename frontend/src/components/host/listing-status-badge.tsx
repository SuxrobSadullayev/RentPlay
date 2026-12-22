"use client";

import { useI18n } from "@/i18n/dictionary-provider";
import type { ListingStatus } from "@/lib/host-listings";
import { cn } from "@/lib/utils";

const TONES: Record<ListingStatus, string> = {
  DRAFT: "bg-slate-100 text-slate-600 ring-slate-200",
  PENDING_MODERATION: "bg-amber-50 text-amber-700 ring-amber-200",
  ACTIVE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  REJECTED: "bg-rose-50 text-rose-700 ring-rose-200",
  PAUSED: "bg-sky-50 text-sky-700 ring-sky-200",
  HIDDEN: "bg-rose-50 text-rose-700 ring-rose-200",
  ARCHIVED: "bg-slate-100 text-slate-500 ring-slate-200",
};

export function ListingStatusBadge({ status, className }: { status: ListingStatus; className?: string }) {
  const { dict } = useI18n();
  return (
    <span className={cn("inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1", TONES[status], className)}>
      {dict.listingStatuses[status]}
    </span>
  );
}
