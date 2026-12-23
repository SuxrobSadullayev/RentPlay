"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useId } from "react";
import { AdminPageHeader, EmptyRow, FilterChip, LoadError, Pager, PersonLink, useUrlParams } from "@/components/admin/admin-ui";
import { StatusBadge } from "@/components/booking/status-badge";
import { selectClass } from "@/components/host/form-steps";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { backendUrl, request } from "@/lib/api/browser";
import { BOOKING_STATUSES, dateParam, isUuid, listQuery, oneOf, pageParam, type AdminBooking, type Page } from "@/lib/admin";
import { formatDate, formatDay } from "@/lib/dates";
import { formatUZS } from "@/lib/format";
import { cn } from "@/lib/utils";

/** TZ 16.4: barcha bronlar — holat, yaratilgan sana, ishtirokchi (`user_id`) va e'lon (`listing_id`) bo'yicha. */
export function BookingsList() {
  const { locale, dict } = useI18n();
  const t = dict.admin.bookings;
  const id = useId();
  const url = useUrlParams();
  const status = oneOf(BOOKING_STATUSES, url.get("status"));
  const dateFrom = dateParam(url.get("date_from"));
  const dateTo = dateParam(url.get("date_to"));
  const userRaw = url.get("user_id");
  const listingRaw = url.get("listing_id");
  const userId = isUuid(userRaw) ? userRaw : undefined;
  const listingId = isUuid(listingRaw) ? listingRaw : undefined;
  const page = pageParam(url.get("page"));
  const query = listQuery({ status, date_from: dateFrom, date_to: dateTo, user_id: userId, listing_id: listingId }, page);

  const bookings = useQuery({
    queryKey: ["admin", "bookings", query],
    queryFn: () => request<Page<AdminBooking>>(backendUrl(`/admin/bookings?${query}`)),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <AdminPageHeader title={t.title} text={t.text} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="grid gap-1">
          <label htmlFor={`${id}-status`} className="text-xs text-muted-foreground">{t.status}</label>
          <select
            id={`${id}-status`}
            className={cn(selectClass, "w-auto min-w-52")}
            value={status ?? ""}
            onChange={(e) => url.set({ status: e.target.value || undefined })}
          >
            <option value="">{t.allStatuses}</option>
            {BOOKING_STATUSES.map((s) => (
              <option key={s} value={s}>{dict.bookings.statuses[s]}</option>
            ))}
          </select>
        </div>
        <div className="grid gap-1">
          <label htmlFor={`${id}-from`} className="text-xs text-muted-foreground">{t.from}</label>
          <Input id={`${id}-from`} type="date" className="w-auto" value={dateFrom ?? ""} max={dateTo} onChange={(e) => url.set({ date_from: e.target.value || undefined })} />
        </div>
        <div className="grid gap-1">
          <label htmlFor={`${id}-to`} className="text-xs text-muted-foreground">{t.to}</label>
          <Input id={`${id}-to`} type="date" className="w-auto" value={dateTo ?? ""} min={dateFrom} onChange={(e) => url.set({ date_to: e.target.value || undefined })} />
        </div>
      </div>
      {(userId || listingId) && (
        <div className="mb-4 flex flex-wrap gap-2">
          {userId && <FilterChip label={t.userOnly} clearLabel={t.clear} onClear={() => url.set({ user_id: undefined })} />}
          {listingId && <FilterChip label={t.listingOnly} clearLabel={t.clear} onClear={() => url.set({ listing_id: undefined })} />}
        </div>
      )}

      {bookings.isError && !bookings.data ? (
        <LoadError onRetry={() => void bookings.refetch()} />
      ) : !bookings.data ? (
        <Skeleton className="h-80 rounded-2xl" />
      ) : bookings.data.items.length === 0 ? (
        <EmptyRow />
      ) : (
        <>
          <div className={bookings.isPlaceholderData ? "opacity-60 transition-opacity" : undefined}>
            <div className="overflow-x-auto rounded-2xl border bg-white shadow-sm">
              <table className="w-full min-w-[52rem] text-left text-sm">
                <thead className="border-b bg-slate-50 text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">{t.columns.listing}</th>
                    <th scope="col" className="px-4 py-3 font-medium">{t.columns.parties}</th>
                    <th scope="col" className="px-4 py-3 font-medium">{t.columns.dates}</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">{t.columns.total}</th>
                    <th scope="col" className="px-4 py-3 font-medium">{t.columns.status}</th>
                    <th scope="col" className="px-4 py-3 font-medium">{t.columns.created}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {bookings.data.items.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70">
                      <td className="max-w-64 px-4 py-3">
                        <Link href={localePath(locale, `/admin/bookings/${b.id}`)} className="line-clamp-2 font-medium hover:text-primary hover:underline">
                          {b.listing.title}
                        </Link>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <PersonLink user={b.renter} /> <span className="text-muted-foreground">→</span> <PersonLink user={b.host} />
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {formatDay(b.start_date, locale)} – {formatDay(b.end_date, locale)}
                        <span className="block text-xs text-muted-foreground">{t.fields.days.replace("{n}", String(b.days))}</span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">{formatUZS(b.total_amount, locale)}</td>
                      <td className="px-4 py-3"><StatusBadge status={b.status} /></td>
                      <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{formatDate(b.created_at, locale)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <Pager total={bookings.data.total} page={page} onPage={(p) => url.set({ page: String(p) })} />
        </>
      )}
    </>
  );
}
