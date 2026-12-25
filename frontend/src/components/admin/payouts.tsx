"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AdminCard, AdminPageHeader, EmptyRow, Fields, LoadError, Pager, Pill, useAdminMutation, useUrlParams } from "@/components/admin/admin-ui";
import { Field, fieldAria } from "@/components/auth/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { localePath } from "@/i18n/paths";
import { listQuery, pageParam, type Page } from "@/lib/admin";
import { backendUrl, request } from "@/lib/api/browser";
import { formatDateTime, formatDay, todayInTashkent } from "@/lib/dates";
import { formatUZS } from "@/lib/format";
import { formatUzPhone } from "@/lib/phone";
import { groupCard, payoutProblems, type AdminPayout, type DueDetail, type DueHost } from "@/lib/payouts";

const KEY = ["admin", "payouts"] as const;

/** Host'larga to'lovlar (TZ 10.4): kimga o'tkazish kerak va nima o'tkazilgan. */
export function Payouts() {
  const { locale, dict } = useI18n();
  const t = dict.admin.payouts;
  const url = useUrlParams();
  const page = pageParam(url.get("page"));
  const [duePage, setDuePage] = useState(1);
  const due = useQuery({
    queryKey: [...KEY, "due", duePage],
    queryFn: () => request<Page<DueHost>>(backendUrl(`/admin/payouts/due?${listQuery({}, duePage)}`)),
    placeholderData: keepPreviousData,
  });
  const history = useQuery({
    queryKey: [...KEY, "history", page],
    queryFn: () => request<Page<AdminPayout>>(backendUrl(`/admin/payouts?${listQuery({}, page)}`)),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="space-y-8">
      <section>
        <AdminPageHeader title={t.title} text={t.text} />
        {due.isError && !due.data ? (
          <LoadError onRetry={() => void due.refetch()} />
        ) : !due.data ? (
          <Skeleton className="h-40 rounded-2xl" />
        ) : due.data.items.length === 0 ? (
          <EmptyRow>{t.nothingDue}</EmptyRow>
        ) : (
          <>
            <ul className="divide-y rounded-2xl border bg-white shadow-sm">
              {due.data.items.map((h) => (
                <li key={h.host_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div>
                    <Link href={localePath(locale, `/admin/payouts/${h.host_id}`)} className="font-medium hover:text-primary hover:underline">{h.host_name}</Link>
                    <p className="text-xs text-muted-foreground">
                      {formatMessage(t.bookingsCount, { count: h.bookings })} · {formatMessage(t.readySince, { date: formatDateTime(h.ready_since, locale) })}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {!h.has_card && <Pill tone="problem">{t.noCard}</Pill>}
                    <span className="font-semibold tabular-nums">{formatUZS(h.amount, locale)}</span>
                  </div>
                </li>
              ))}
            </ul>
            <Pager total={due.data.total} page={duePage} onPage={setDuePage} />
          </>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-xl font-bold">{t.history}</h2>
        {history.isError && !history.data ? (
          <LoadError onRetry={() => void history.refetch()} />
        ) : !history.data ? (
          <Skeleton className="h-40 rounded-2xl" />
        ) : history.data.items.length === 0 ? (
          <EmptyRow />
        ) : (
          <>
            <ul className="divide-y rounded-2xl border bg-white shadow-sm">
              {history.data.items.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div>
                    <p className="font-medium">{p.host_name}</p>
                    <p className="text-xs break-all text-muted-foreground">{formatDay(p.paid_on, locale)} · •••• {p.card_last4} · {p.reference}</p>
                  </div>
                  <span className="font-semibold tabular-nums">{formatUZS(p.amount, locale)}</span>
                </li>
              ))}
            </ul>
            <Pager total={history.data.total} page={page} onPage={(p) => url.set({ page: String(p) })} />
          </>
        )}
      </section>
    </div>
  );
}

/** Bitta host: qaysi kartaga, qancha, qaysi bronlar uchun — va o'tkazmani qayd qilish. */
export function PayoutCase({ hostId, actorId }: { hostId: string; actorId: string }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.payouts;
  const detail = useQuery({
    queryKey: [...KEY, "host", hostId],
    queryFn: () => request<DueDetail>(backendUrl(`/admin/payouts/due/${hostId}`)),
  });
  const d = detail.data;
  return (
    <div className="space-y-6">
      <Link href={localePath(locale, "/admin/payouts")} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        {t.back}
      </Link>
      {detail.isError && !d ? (
        <LoadError onRetry={() => void detail.refetch()} />
      ) : !d ? (
        <Skeleton className="h-96 rounded-3xl" />
      ) : (
        <>
          <AdminCard>
            <h1 className="text-2xl font-extrabold">{d.host_name}</h1>
            <p className="mt-1 text-3xl font-extrabold tabular-nums">{formatUZS(d.amount, locale)}</p>
            <div className="mt-5">
              <Fields
                rows={[
                  [t.card, d.card ? <span key="n" className="font-mono text-base font-semibold select-all">{groupCard(d.card.number)}</span> : t.noCard],
                  [t.holder, d.card?.holder ?? "—"],
                  [t.phone, formatUzPhone(d.host_phone)],
                  [t.cardChanged, d.card ? formatDateTime(d.card.updated_at, locale) : "—"],
                ]}
              />
            </div>
          </AdminCard>
          {d.items.length === 0 ? (
            <EmptyRow>{t.nothingDue}</EmptyRow>
          ) : (
            <>
              <AdminCard title={t.forBookings}>
                <ul className="divide-y text-sm">
                  {d.items.map((i) => (
                    <li key={i.booking_id} className="flex flex-wrap justify-between gap-3 py-2">
                      <Link href={localePath(locale, `/admin/bookings/${i.booking_id}`)} className="hover:text-primary hover:underline">
                        {i.listing_title} · {formatDay(i.start_date, locale)} – {formatDay(i.end_date, locale)}
                      </Link>
                      <span className="font-medium tabular-nums">{formatUZS(i.amount, locale)}</span>
                    </li>
                  ))}
                </ul>
              </AdminCard>
              {hostId === actorId ? (
                <EmptyRow>{dict.admin.ownCase}</EmptyRow>
              ) : d.card ? (
                // Karta yoki summa yangilansa, forma ham yangidan boshlanadi: eski raqamga tasdiq qolib ketmasin.
                <PayForm key={`${d.card.number}:${d.amount}`} detail={d} last4={d.card.last4} onFailed={() => void detail.refetch()} />
              ) : (
                <EmptyRow>{t.askForCard}</EmptyRow>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

function PayForm({ detail, last4, onFailed }: { detail: DueDetail; last4: string; onFailed: () => void }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.payouts;
  const [form, setForm] = useState({ reference: "", paidOn: todayInTashkent() });
  const [errors, setErrors] = useState<ReturnType<typeof payoutProblems>>({});
  const pay = useAdminMutation({
    fn: async () => {
      try {
        return await request<AdminPayout>(backendUrl("/admin/payouts"), {
          method: "POST",
          json: { host_id: detail.host_id, expected_amount: detail.amount, expected_card_last4: last4, reference: form.reference.trim(), paid_on: form.paidOn },
        });
      } catch (error) {
        onFailed(); // summa yoki karta o'zgargan bo'lishi mumkin — ekrandagi ma'lumot yangilansin
        throw error;
      }
    },
    success: t.done,
    invalidate: [[...KEY]],
  });
  const referenceError = errors.reference && t.referenceInvalid;
  const dateError = errors.paidOn && t.dateInvalid;
  return (
    <AdminCard title={t.record} text={formatMessage(t.recordText, { amount: formatUZS(detail.amount, locale), last4 })}>
      <form
        noValidate
        className="grid gap-4 sm:max-w-md"
        onSubmit={(e) => {
          e.preventDefault();
          const found = payoutProblems(form);
          setErrors(found);
          if (Object.keys(found).length === 0) pay.mutate(undefined);
        }}
      >
        <Field id="po-reference" label={t.reference} error={referenceError}>
          <Input {...fieldAria("po-reference", referenceError)} maxLength={100} value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
        </Field>
        <Field id="po-date" label={t.paidOn} error={dateError}>
          <Input {...fieldAria("po-date", dateError)} type="date" max={todayInTashkent()} value={form.paidOn} onChange={(e) => setForm({ ...form, paidOn: e.target.value })} />
        </Field>
        <Button type="submit" className="w-fit" disabled={pay.isPending}>{t.submit}</Button>
      </form>
    </AdminCard>
  );
}
