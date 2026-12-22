"use client";

import { CalendarClockIcon, InfoIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { inclusiveDays } from "@/lib/dates";
import { formatUZS } from "@/lib/format";
import { busyDaySet, rangeHasBusyDay } from "./busy-days";

type Props = {
  dailyPrice: number;
  deposit: number;
  minDays: number;
  maxDays: number | null;
  busy: { start_date: string; end_date: string }[];
  today: string;
};

/**
 * Narx kalkulyatori (TZ 6.5–6.6): ijara = kunlik narx × kunlar soni, depozit alohida.
 * Bu faqat taxmin — haqiqiy summa bron paytida SERVERDA hisoblanadi (backend `expected_total` bilan
 * solishtiradi), shuning uchun bu yerda komissiya yoki chegirma o'ylab topilmaydi.
 * Onlayn bron (F3) qo'shilganda shu kartochkaga "Bron qilish" tugmasi keladi.
 */
export function PriceEstimate({ dailyPrice, deposit, minDays, maxDays, busy, today }: Props) {
  const { locale, dict } = useI18n();
  const t = dict.listingPage;
  const busyDays = useMemo(() => busyDaySet(busy), [busy]);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");

  const days = start && end && end >= start ? inclusiveDays(start, end) : 0;
  const problem =
    days === 0
      ? null
      : days < minDays
        ? formatMessage(t.tooShort, { count: minDays })
        : maxDays !== null && days > maxDays
          ? formatMessage(t.tooLong, { count: maxDays })
          : rangeHasBusyDay(busyDays, start, end)
            ? t.datesBusy
            : null;

  return (
    <div className="grid gap-4">
      <p className="flex items-baseline gap-1.5">
        <span className="text-3xl font-extrabold">{formatUZS(dailyPrice, locale)}</span>
        <span className="text-sm text-muted-foreground">{t.perDay}</span>
      </p>

      <div>
        <p className="mb-2 text-sm font-semibold">{t.estimateTitle}</p>
        <div className="grid grid-cols-2 overflow-hidden rounded-2xl border">
          <label className="grid gap-0.5 border-r px-3 py-2">
            <span className="text-[0.7rem] text-muted-foreground">{dict.catalog.dateFrom}</span>
            <input
              type="date"
              min={today}
              value={start}
              onChange={(e) => {
                setStart(e.target.value);
                if (end && e.target.value > end) setEnd("");
              }}
              className="bg-transparent text-sm font-semibold outline-none"
            />
          </label>
          <label className="grid gap-0.5 px-3 py-2">
            <span className="text-[0.7rem] text-muted-foreground">{dict.catalog.dateTo}</span>
            <input
              type="date"
              min={start || today}
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              className="bg-transparent text-sm font-semibold outline-none"
            />
          </label>
        </div>
      </div>

      {days === 0 ? (
        <p className="text-sm text-muted-foreground">{t.estimateHint}</p>
      ) : problem ? (
        <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{problem}</p>
      ) : (
        <dl className="grid gap-2 text-sm">
          <Row label={formatMessage(t.rentalLine, { price: formatUZS(dailyPrice, locale), days })} value={formatUZS(dailyPrice * days, locale)} />
          {deposit > 0 && <Row label={t.deposit} value={formatUZS(deposit, locale)} />}
          <div className="mt-1 flex justify-between border-t pt-3 font-bold">
            <dt>{t.estimateTotal}</dt>
            <dd>{formatUZS(dailyPrice * days, locale)}</dd>
          </div>
          {deposit > 0 && (
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <InfoIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {t.depositNote}
            </p>
          )}
        </dl>
      )}

      <p className="flex items-center gap-2 rounded-xl bg-accent px-3 py-2.5 text-sm text-accent-foreground">
        <CalendarClockIcon className="size-4 shrink-0" aria-hidden />
        {t.bookingSoon}
      </p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
