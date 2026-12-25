"use client";

import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, CreditCardIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyRow, LoadError, Pager, Pill } from "@/components/admin/admin-ui";
import { Field, fieldAria } from "@/components/auth/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { localePath } from "@/i18n/paths";
import { useErrorMessage } from "@/i18n/use-error-message";
import { listQuery, type Page } from "@/lib/admin";
import { backendUrl, request } from "@/lib/api/browser";
import { formatDateTime, formatDay } from "@/lib/dates";
import { formatUZS } from "@/lib/format";
import { cardDigits, cardProblems, STATE_TONE, type Earning, type Earnings as Summary, type Payout, type PayoutCard } from "@/lib/payouts";

const KEY = ["host-earnings"] as const;

/** Host daromadi (TZ 10.4): pul qaysi bosqichda, qaysi kartaga va qachon o'tkazilgan. */
export function Earnings() {
  const { locale, dict } = useI18n();
  const t = dict.earnings;
  const [page, setPage] = useState(1);
  const [payoutPage, setPayoutPage] = useState(1);
  const summary = useQuery({ queryKey: [...KEY, "summary"], queryFn: () => request<Summary>(backendUrl("/host/earnings")) });
  const items = useQuery({
    queryKey: [...KEY, "items", page],
    queryFn: () => request<Page<Earning>>(backendUrl(`/host/earnings/bookings?${listQuery({}, page)}`)),
    placeholderData: keepPreviousData,
  });
  const payouts = useQuery({
    queryKey: [...KEY, "payouts", payoutPage],
    queryFn: () => request<Page<Payout>>(backendUrl(`/host/payouts?${listQuery({}, payoutPage)}`)),
    placeholderData: keepPreviousData,
  });
  const s = summary.data;

  return (
    <div className="grid gap-8">
      <div>
        <Link href={localePath(locale, "/host")} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon className="size-4" aria-hidden />
          {dict.host.dashboardTitle}
        </Link>
        <h1 className="mt-3 text-3xl font-extrabold">{t.title}</h1>
        {s && <p className="mt-1 text-sm text-muted-foreground">{formatMessage(t.text, { days: s.hold_days })}</p>}
      </div>

      {summary.isError && !s ? (
        <LoadError onRetry={() => void summary.refetch()} />
      ) : !s ? (
        <Skeleton className="h-28 rounded-3xl" />
      ) : (
        <>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(["upcoming", "waiting", "ready", "paid"] as const).map((key) => (
              <div key={key} className="rounded-3xl border bg-white p-5 shadow-sm">
                <dt className="text-sm text-muted-foreground">{t.stats[key]}</dt>
                <dd className="mt-1 text-xl font-extrabold tabular-nums">{formatUZS(s[key], locale)}</dd>
              </div>
            ))}
          </dl>
          <CardSection card={s.card} />
        </>
      )}

      <section className="grid gap-3">
        <h2 className="text-xl font-bold">{t.bookings}</h2>
        {items.isError && !items.data ? (
          <LoadError onRetry={() => void items.refetch()} />
        ) : !items.data ? (
          <Skeleton className="h-40 rounded-2xl" />
        ) : items.data.items.length === 0 ? (
          <EmptyRow>{t.noBookings}</EmptyRow>
        ) : (
          <>
            <ul className="divide-y rounded-2xl border bg-white shadow-sm">
              {items.data.items.map((e) => (
                <li key={e.booking_id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <Link href={localePath(locale, `/bookings/${e.booking_id}`)} className="font-medium hover:text-primary hover:underline">{e.listing_title}</Link>
                    <p className="text-xs text-muted-foreground">
                      {formatDay(e.start_date, locale)} – {formatDay(e.end_date, locale)}
                      {e.state === "WAITING" && e.available_at && ` · ${formatMessage(t.from, { date: formatDateTime(e.available_at, locale) })}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-semibold tabular-nums">{formatUZS(e.amount, locale)}</span>
                    <Pill tone={STATE_TONE[e.state]}>{t.states[e.state]}</Pill>
                  </div>
                </li>
              ))}
            </ul>
            <Pager total={items.data.total} page={page} onPage={setPage} />
          </>
        )}
      </section>

      <section className="grid gap-3">
        <h2 className="text-xl font-bold">{t.payouts}</h2>
        {payouts.isError && !payouts.data ? (
          <LoadError onRetry={() => void payouts.refetch()} />
        ) : !payouts.data ? (
          <Skeleton className="h-24 rounded-2xl" />
        ) : payouts.data.items.length === 0 ? (
          <EmptyRow>{t.noPayouts}</EmptyRow>
        ) : (
          <>
            <ul className="divide-y rounded-2xl border bg-white shadow-sm">
              {payouts.data.items.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                  <div>
                    <p className="font-medium">{formatDay(p.paid_on, locale)}</p>
                    <p className="text-xs break-all text-muted-foreground">•••• {p.card_last4} · {p.reference}</p>
                  </div>
                  <span className="font-semibold tabular-nums">{formatUZS(p.amount, locale)}</span>
                </li>
              ))}
            </ul>
            <Pager total={payouts.data.total} page={payoutPage} onPage={setPayoutPage} />
          </>
        )}
      </section>
    </div>
  );
}

function CardSection({ card }: { card: PayoutCard | null }) {
  const { dict } = useI18n();
  const t = dict.earnings.card;
  const [editing, setEditing] = useState(false);
  return (
    <section className="rounded-3xl border bg-white p-5 shadow-sm sm:p-6">
      <h2 className="flex items-center gap-2 font-bold">
        <CreditCardIcon className="size-5 text-primary" aria-hidden />
        {t.title}
      </h2>
      {card && !editing ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm">
          <p>
            <span className="font-semibold">•••• {card.last4}</span> · {card.holder}
          </p>
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>{t.change}</Button>
        </div>
      ) : (
        <CardForm required={!card} onClose={() => setEditing(false)} />
      )}
    </section>
  );
}

function CardForm({ required, onClose }: { required: boolean; onClose: () => void }) {
  const { dict } = useI18n();
  const t = dict.earnings.card;
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ number: "", holder: "" });
  const [errors, setErrors] = useState<ReturnType<typeof cardProblems>>({});
  const save = useMutation({
    mutationFn: () =>
      request<PayoutCard>(backendUrl("/host/payout-card"), { method: "PUT", json: { number: cardDigits(form.number), holder: form.holder.trim() } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: KEY });
      toast.success(t.saved);
      onClose();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });
  const numberError = errors.number && t.numberInvalid;
  const holderError = errors.holder && t.holderInvalid;
  return (
    <form
      noValidate
      className="mt-3 grid gap-4 sm:max-w-md"
      onSubmit={(e) => {
        e.preventDefault();
        const found = cardProblems(form);
        setErrors(found);
        if (Object.keys(found).length === 0) save.mutate();
      }}
    >
      <p className="text-sm text-muted-foreground">{required ? t.needed : t.changeNote}</p>
      <Field id="card-number" label={t.number} error={numberError} hint={t.numberHint}>
        <Input {...fieldAria("card-number", numberError, t.numberHint)} inputMode="numeric" autoComplete="off" maxLength={23} placeholder="8600 0000 0000 0000" className="h-11" value={form.number} onChange={(e) => setForm({ ...form, number: e.target.value })} />
      </Field>
      <Field id="card-holder" label={t.holder} error={holderError}>
        <Input {...fieldAria("card-holder", holderError)} autoComplete="off" maxLength={100} className="h-11" value={form.holder} onChange={(e) => setForm({ ...form, holder: e.target.value })} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending}>{t.save}</Button>
        {!required && <Button type="button" variant="ghost" onClick={onClose}>{dict.bookings.back}</Button>}
      </div>
    </form>
  );
}
