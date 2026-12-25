"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { AdminPageHeader, LoadError } from "@/components/admin/admin-ui";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { backendUrl, request } from "@/lib/api/browser";
import { DASHBOARD_RANGES, rangeDates, type Dashboard, type DashboardRange } from "@/lib/admin";
import { formatCount, formatUZS } from "@/lib/format";
import { cn } from "@/lib/utils";

type StatKey = keyof Dashboard;

/** TZ 16.1. Davr faqat bronlar va pulga ta'sir qiladi (backend shunday hisoblaydi), qolganlari — hozirgi holat. */
const GROUPS: { id: "people" | "bookings" | "money" | "queue"; keys: StatKey[]; money?: boolean }[] = [
  { id: "people", keys: ["users_total", "active_hosts", "active_listings", "listings_pending_moderation"] },
  { id: "bookings", keys: ["bookings_total", "bookings_completed", "bookings_refund_pending"] },
  { id: "money", keys: ["gmv", "commission", "refunds", "payouts_due"], money: true },
  { id: "queue", keys: ["open_disputes", "open_message_reports"] },
];

/** Karta bosilsa — tegishli ro'yxat. */
const LINKS: Partial<Record<StatKey, string>> = {
  users_total: "/admin/users",
  active_listings: "/admin/listings?status=ACTIVE",
  listings_pending_moderation: "/admin/listings",
  open_message_reports: "/admin/reports",
  bookings_total: "/admin/bookings",
  bookings_completed: "/admin/bookings?status=COMPLETED",
  bookings_refund_pending: "/admin/bookings?status=REFUND_PENDING",
  payouts_due: "/admin/payouts",
  open_disputes: "/admin/disputes",
};

/** Nolga teng bo'lmasa — admin e'tibori kerak (sariq rang). */
const ATTENTION: StatKey[] = ["listings_pending_moderation", "bookings_refund_pending", "payouts_due", "open_disputes", "open_message_reports"];

export function AdminDashboard() {
  const { locale, dict } = useI18n();
  const t = dict.admin.dashboard;
  const [range, setRange] = useState<DashboardRange>("all");
  const query = useQuery({
    queryKey: ["admin", "dashboard", range],
    queryFn: () => request<Dashboard>(backendUrl(`/admin/dashboard?${new URLSearchParams(rangeDates(range))}`)),
    placeholderData: (previous) => previous,
  });

  return (
    <>
      <AdminPageHeader title={t.title} text={t.periodNote}>
        <div role="radiogroup" aria-label={t.rangeLabel} className="flex rounded-full border bg-white p-1 text-sm shadow-sm">
          {DASHBOARD_RANGES.map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={range === r}
              onClick={() => setRange(r)}
              className={cn(
                "rounded-full px-3 py-1 font-medium transition",
                range === r ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t.ranges[r]}
            </button>
          ))}
        </div>
      </AdminPageHeader>

      {query.isError && !query.data ? (
        <LoadError onRetry={() => void query.refetch()} />
      ) : (
        <div className={cn("space-y-6", query.isFetching && query.data && "opacity-70 transition-opacity")}>
          {GROUPS.map((group) => (
            <section key={group.id} aria-labelledby={`stats-${group.id}`}>
              <h2 id={`stats-${group.id}`} className="mb-3 text-sm font-semibold text-muted-foreground">
                {t.groups[group.id]}
              </h2>
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {group.keys.map((key) => {
                  const value = query.data?.[key];
                  const attention = ATTENTION.includes(key) && typeof value === "number" && value > 0;
                  const hint = (t.hints as Partial<Record<StatKey, string>>)[key];
                  const href = LINKS[key];
                  const content = (
                    <>
                      <p className="text-sm text-muted-foreground">{t.stats[key]}</p>
                      {value === undefined ? (
                        <Skeleton className="mt-2 h-8 w-24" />
                      ) : (
                        <p className="mt-1 text-2xl font-extrabold tabular-nums">
                          {group.money ? formatUZS(value, locale) : formatCount(value)}
                        </p>
                      )}
                      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
                    </>
                  );
                  const box = cn("block h-full rounded-2xl border bg-white p-4 shadow-sm", attention && "border-amber-300 bg-amber-50/60");
                  return (
                    <li key={key}>
                      {href ? (
                        <Link href={localePath(locale, href)} className={cn(box, "transition hover:border-primary/40 hover:shadow-md")}>
                          {content}
                        </Link>
                      ) : (
                        <div className={box}>{content}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
