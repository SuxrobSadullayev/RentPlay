"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ScaleIcon } from "lucide-react";
import Link from "next/link";
import { AdminPageHeader, EmptyRow, FilterTabs, LoadError, Pager, Pill, useUrlParams } from "@/components/admin/admin-ui";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { Skeleton } from "@/components/ui/skeleton";
import { backendUrl, request } from "@/lib/api/browser";
import { ADMIN_PAGE_SIZE, DISPUTE_FILTERS, disputeStatuses, oneOf, pageParam, type AdminDispute, type DisputeFilter, type DisputeStatus, type Page } from "@/lib/admin";
import { formatDateTime } from "@/lib/dates";
import { formatUZS } from "@/lib/format";
import { cn } from "@/lib/utils";

export const DISPUTE_TONE: Record<DisputeStatus, "wait" | "info" | "ok"> = { OPEN: "wait", UNDER_REVIEW: "info", RESOLVED: "ok" };

/** TZ 16.5: nizolar navbati — sukut bo'yicha hal qilinmaganlar (dashboard'dagi son bilan bir xil), eng eskisi birinchi. */
export function DisputesList({ adminId }: { adminId: string }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.disputes;
  const url = useUrlParams();
  const filter: DisputeFilter = oneOf(DISPUTE_FILTERS, url.get("status")) ?? "active";
  const page = pageParam(url.get("page"));
  const params = new URLSearchParams(disputeStatuses(filter).map((s) => ["status", s]));
  params.set("limit", String(ADMIN_PAGE_SIZE));
  params.set("offset", String((page - 1) * ADMIN_PAGE_SIZE));
  const query = params.toString();

  const disputes = useQuery({
    queryKey: ["admin", "disputes", query],
    queryFn: () => request<Page<AdminDispute>>(backendUrl(`/admin/disputes?${query}`)),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <AdminPageHeader title={t.title} text={t.text} />
      <div className="mb-4">
        <FilterTabs
          label={t.filter}
          value={filter}
          options={DISPUTE_FILTERS.map((f) => ({ value: f, label: t.filters[f] }))}
          onChange={(value) => url.set({ status: value === "active" ? undefined : value })}
        />
      </div>
      {disputes.isError && !disputes.data ? (
        <LoadError onRetry={() => void disputes.refetch()} />
      ) : !disputes.data ? (
        <Skeleton className="h-80 rounded-2xl" />
      ) : disputes.data.items.length === 0 ? (
        <EmptyRow />
      ) : (
        <>
          <ul className={cn("space-y-3", disputes.isPlaceholderData && "opacity-60 transition-opacity")}>
            {disputes.data.items.map((d) => (
              <li key={d.id}>
                <Link
                  href={localePath(locale, `/admin/disputes/${d.id}`)}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border bg-white p-4 shadow-sm transition hover:border-primary/40 hover:shadow-md"
                >
                  <div className="min-w-0 flex-1">
                    <p className="inline-flex items-center gap-2 font-semibold">
                      <ScaleIcon className="size-4 text-rose-600" aria-hidden />
                      {dict.dispute.categories[d.category]}
                    </p>
                    <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{d.description}</p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {t.openedBy.replace("{party}", dict.bookings.actors[d.opened_by]).replace("{date}", formatDateTime(d.created_at, locale))}
                      {d.claimed_amount != null && <> · {t.claimed.replace("{amount}", formatUZS(d.claimed_amount, locale))}</>}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <Pill tone={DISPUTE_TONE[d.status]}>{t.statuses[d.status]}</Pill>
                    {d.status === "UNDER_REVIEW" && (
                      <span className="text-xs text-muted-foreground">{d.assigned_admin_id === adminId ? t.assignedMe : t.assignedOther}</span>
                    )}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <Pager total={disputes.data.total} page={page} onPage={(p) => url.set({ page: String(p) })} />
        </>
      )}
    </>
  );
}
