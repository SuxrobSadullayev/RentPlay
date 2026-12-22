"use client";

import { useQuery } from "@tanstack/react-query";
import { CalendarIcon, ChevronRightIcon, ImageOffIcon, InboxIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { backendUrl, request } from "@/lib/api/browser";
import type { Booking } from "@/lib/bookings";
import { formatDay } from "@/lib/dates";
import { formatUZS } from "@/lib/format";
import { cn } from "@/lib/utils";
import { StatusBadge } from "./status-badge";

type Page = { items: Booking[]; total: number };
type Party = "RENTER" | "HOST";

export const bookingsKey = (party: Party) => ["bookings", party] as const;

/** Mening bronlarim (TZ 3.2): ijarachi sifatida va (host bo'lsa) menga kelgan so'rovlar. */
export function BookingsList({ isHost, initialParty = "RENTER" }: { isHost: boolean; initialParty?: Party }) {
  const { locale, dict } = useI18n();
  const t = dict.bookings;
  const [party, setParty] = useState<Party>(isHost ? initialParty : "RENTER");
  const query = useQuery({
    queryKey: bookingsKey(party),
    queryFn: () => request<Page>(backendUrl(`/bookings?as_party=${party}&limit=50`)),
  });

  return (
    <div className="grid gap-5">
      {isHost && (
        <div className="inline-flex w-fit rounded-full bg-muted p-1" role="tablist">
          {(["RENTER", "HOST"] as const).map((p) => (
            <button
              key={p}
              role="tab"
              aria-selected={party === p}
              onClick={() => setParty(p)}
              className={cn(
                "rounded-full px-4 py-2 text-sm font-medium transition",
                party === p ? "bg-white shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {p === "RENTER" ? t.asRenter : t.asHost}
            </button>
          ))}
        </div>
      )}

      {query.isPending ? (
        <div className="grid gap-3">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}
        </div>
      ) : query.isError ? (
        <EmptyState icon={<InboxIcon />} title={t.loadError} text="" />
      ) : query.data.items.length === 0 ? (
        <EmptyState icon={<InboxIcon />} title={t.empty} text={party === "RENTER" ? t.emptyHint : ""}>
          {party === "RENTER" && (
            <Link href={localePath(locale, "/catalog")} className={cn(buttonVariants({ size: "sm" }), "mt-2")}>
              {t.toCatalog}
            </Link>
          )}
        </EmptyState>
      ) : (
        <ul className="grid gap-3">
          {query.data.items.map((b) => (
            <li key={b.id}>
              <Link
                href={localePath(locale, `/bookings/${b.id}`)}
                className="group flex items-center gap-4 rounded-2xl border bg-white p-3 shadow-sm transition hover:shadow-md"
              >
                <div className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-muted">
                  {b.listing.main_image_url ? (
                    <Image src={b.listing.main_image_url} alt="" fill unoptimized sizes="80px" className="object-cover" />
                  ) : (
                    <ImageOffIcon className="absolute inset-0 m-auto size-5 text-muted-foreground" aria-hidden />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{b.listing.title}</p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <CalendarIcon className="size-3.5" aria-hidden />
                    {formatDay(b.start_date, locale)} — {formatDay(b.end_date, locale)}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <StatusBadge status={b.status} />
                    <span className="text-sm font-semibold">{formatUZS(b.total_amount, locale)}</span>
                  </div>
                </div>
                <ChevronRightIcon className="size-5 text-muted-foreground transition group-hover:translate-x-0.5" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
