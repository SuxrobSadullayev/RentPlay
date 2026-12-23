"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useId } from "react";
import { AdminPageHeader, EmptyRow, FilterChip, LoadError, Pager, Pill, useUrlParams } from "@/components/admin/admin-ui";
import { paymentTone } from "@/components/admin/booking-case";
import { selectClass } from "@/components/host/form-steps";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { backendUrl, request } from "@/lib/api/browser";
import { isUuid, listQuery, oneOf, pageParam, PAYMENT_PROVIDERS, PAYMENT_STATUSES, type AdminPayment, type Page } from "@/lib/admin";
import { formatDateTime } from "@/lib/dates";
import { formatUZS } from "@/lib/format";
import { cn } from "@/lib/utils";

/** TZ 16.4: to'lovlar — holat, to'lov tizimi va bron bo'yicha filtr. */
export function PaymentsList() {
  const { locale, dict } = useI18n();
  const t = dict.admin.payments;
  const id = useId();
  const url = useUrlParams();
  const status = oneOf(PAYMENT_STATUSES, url.get("status"));
  const provider = oneOf(PAYMENT_PROVIDERS, url.get("provider"));
  const bookingRaw = url.get("booking_id");
  const bookingId = isUuid(bookingRaw) ? bookingRaw : undefined;
  const page = pageParam(url.get("page"));
  const query = listQuery({ status, provider, booking_id: bookingId }, page);

  const payments = useQuery({
    queryKey: ["admin", "payments", query],
    queryFn: () => request<Page<AdminPayment>>(backendUrl(`/admin/payments?${query}`)),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <AdminPageHeader title={t.title} text={t.text} />
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="grid gap-1">
          <label htmlFor={`${id}-status`} className="text-xs text-muted-foreground">{t.status}</label>
          <select id={`${id}-status`} className={cn(selectClass, "w-auto min-w-48")} value={status ?? ""} onChange={(e) => url.set({ status: e.target.value || undefined })}>
            <option value="">{t.allStatuses}</option>
            {PAYMENT_STATUSES.map((s) => (
              <option key={s} value={s}>{t.statuses[s]}</option>
            ))}
          </select>
        </div>
        <div className="grid gap-1">
          <label htmlFor={`${id}-provider`} className="text-xs text-muted-foreground">{t.provider}</label>
          <select id={`${id}-provider`} className={cn(selectClass, "w-auto min-w-40")} value={provider ?? ""} onChange={(e) => url.set({ provider: e.target.value || undefined })}>
            <option value="">{t.allProviders}</option>
            {PAYMENT_PROVIDERS.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </div>
        {bookingId && <FilterChip label={t.bookingOnly} clearLabel={dict.admin.bookings.clear} onClear={() => url.set({ booking_id: undefined })} />}
      </div>

      {payments.isError && !payments.data ? (
        <LoadError onRetry={() => void payments.refetch()} />
      ) : !payments.data ? (
        <Skeleton className="h-80 rounded-2xl" />
      ) : payments.data.items.length === 0 ? (
        <EmptyRow />
      ) : (
        <>
          <div className={payments.isPlaceholderData ? "opacity-60 transition-opacity" : undefined}>
            <div className="overflow-x-auto rounded-2xl border bg-white shadow-sm">
              <table className="w-full min-w-[44rem] text-left text-sm">
                <thead className="border-b bg-slate-50 text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-medium">{t.columns.created}</th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">{t.columns.amount}</th>
                    <th scope="col" className="px-4 py-3 font-medium">{t.columns.provider}</th>
                    <th scope="col" className="px-4 py-3 font-medium">{t.columns.transaction}</th>
                    <th scope="col" className="px-4 py-3 font-medium">{t.columns.status}</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {payments.data.items.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Link href={localePath(locale, `/admin/payments/${p.id}`)} className="font-medium hover:text-primary hover:underline">
                          {formatDateTime(p.created_at, locale)}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums">{formatUZS(p.amount, locale)}</td>
                      <td className="px-4 py-3">{p.provider}</td>
                      <td className="max-w-48 truncate px-4 py-3 font-mono text-xs" title={p.provider_transaction_id}>{p.provider_transaction_id}</td>
                      <td className="px-4 py-3"><Pill tone={paymentTone(p.status)}>{t.statuses[p.status] ?? p.status}</Pill></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <Pager total={payments.data.total} page={page} onPage={(p) => url.set({ page: String(p) })} />
        </>
      )}
    </>
  );
}
