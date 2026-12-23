"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { AdminCard, Fields, LoadError, Pill } from "@/components/admin/admin-ui";
import { paymentTone } from "@/components/admin/booking-case";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { backendUrl, request } from "@/lib/api/browser";
import type { PaymentDetail as Detail } from "@/lib/admin";
import { formatDateTime } from "@/lib/dates";
import { formatUZS } from "@/lib/format";

/**
 * To'lovni ko'rish: provayder tranzaksiyasi va har bir so'rov/javob (backend `payment_events` — xatolar ham).
 * Nizolarda "Payme nima yuborgan, biz nima javob berganmiz" degan savolga javob shu yerda.
 */
export function PaymentDetail({ paymentId }: { paymentId: string }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.payments;
  const detail = useQuery({
    queryKey: ["admin", "payment", paymentId],
    queryFn: () => request<Detail>(backendUrl(`/admin/payments/${paymentId}`)),
  });

  return (
    <div className="space-y-6">
      <Link href={localePath(locale, "/admin/payments")} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        {t.back}
      </Link>
      {detail.isError ? (
        <LoadError onRetry={() => void detail.refetch()} />
      ) : !detail.data ? (
        <Skeleton className="h-96 rounded-3xl" />
      ) : (
        <>
          <AdminCard>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-extrabold tabular-nums">
                  {t.title1}: {formatUZS(detail.data.payment.amount, locale)}
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">{formatDateTime(detail.data.payment.created_at, locale)}</p>
              </div>
              <Pill tone={paymentTone(detail.data.payment.status)}>{t.statuses[detail.data.payment.status] ?? detail.data.payment.status}</Pill>
            </div>
            <div className="mt-5">
              <Fields
                rows={[
                  [t.provider, detail.data.payment.provider],
                  [t.transaction, <code key="tx" className="text-xs break-all">{detail.data.payment.provider_transaction_id}</code>],
                  [t.providerState, `${detail.data.payment.provider_state} — ${t.paymeStates[String(detail.data.payment.provider_state)] ?? "—"}`],
                  [t.cancelReason, detail.data.payment.cancel_reason ?? "—"],
                ]}
              />
            </div>
            <Link
              href={localePath(locale, `/admin/bookings/${detail.data.payment.booking_id}`)}
              className={buttonVariants({ variant: "outline", size: "sm", className: "mt-5" })}
            >
              {t.openBooking}
            </Link>
          </AdminCard>
          <AdminCard title={t.events} text={t.eventsText}>
            {detail.data.events.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t.noEvents}</p>
            ) : (
              <ol className="space-y-3">
                {detail.data.events.map((e, i) => (
                  <li key={`${e.created_at}-${i}`} className="rounded-2xl border p-3 text-sm">
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-mono font-semibold">{e.method}</span>
                      <span className="text-xs text-muted-foreground">{formatDateTime(e.created_at, locale)}</span>
                      {e.ip_address && <span className="font-mono text-xs text-muted-foreground">IP {e.ip_address}</span>}
                      {"error" in e.response && <Pill tone="problem">error</Pill>}
                    </p>
                    <div className="mt-2 grid gap-2 lg:grid-cols-2">
                      <Json label={t.request} value={e.request} />
                      <Json label={t.response} value={e.response} />
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </AdminCard>
        </>
      )}
    </div>
  );
}

function Json({ label, value }: { label: string; value: unknown }) {
  return (
    <details className="group min-w-0 rounded-xl bg-slate-50">
      <summary className="cursor-pointer px-3 py-2 text-xs font-semibold text-muted-foreground">{label}</summary>
      <pre className="max-h-80 overflow-auto px-3 pb-3 font-mono text-xs leading-relaxed">{JSON.stringify(value, null, 2)}</pre>
    </details>
  );
}
