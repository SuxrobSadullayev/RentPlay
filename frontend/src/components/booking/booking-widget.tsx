"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { InfoIcon, LogInIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { busyDaySet, rangeHasBusyDay } from "@/components/listing/busy-days";
import { Button, buttonVariants } from "@/components/ui/button";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { localePath } from "@/i18n/paths";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";
import { ApiError } from "@/lib/api/errors";
import type { Booking, Fulfillment, Quote } from "@/lib/bookings";
import { inclusiveDays } from "@/lib/dates";
import { formatUZS } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CancellationPolicy } from "./cancellation-policy";

export type ViewerState = "guest" | "user" | "owner";

type Props = {
  listing: {
    id: string;
    slug: string;
    daily_price: number;
    min_rental_days: number;
    max_rental_days: number | null;
    pickup_available: boolean;
    delivery_available: boolean;
  };
  busy: { start_date: string; end_date: string }[];
  today: string;
  viewer: ViewerState;
};

/**
 * Bron vidjeti (TZ 6.6, 9.1).
 *
 * Narxni brauzer HISOBLAMAYDI: sanalar tanlangach backend'ning `/bookings/quote` javobi ko'rsatiladi.
 * Bron yaratishda shu summa `expected_total` sifatida yuboriladi — orada narx o'zgargan bo'lsa backend
 * 409 PRICE_CHANGED qaytaradi va foydalanuvchi yangi summani ko'rmasdan to'lab qo'ymaydi.
 */
export function BookingWidget({ listing, busy, today, viewer }: Props) {
  const { locale, dict } = useI18n();
  const t = dict.booking;
  const lp = dict.listingPage;
  const router = useRouter();
  const errorMessage = useErrorMessage();
  const busyDays = useMemo(() => busyDaySet(busy), [busy]);

  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [fulfillment, setFulfillment] = useState<Fulfillment>(listing.pickup_available ? "PICKUP" : "DELIVERY");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const days = start && end && end >= start ? inclusiveDays(start, end) : 0;
  const localProblem =
    days === 0
      ? null
      : days < listing.min_rental_days
        ? formatMessage(lp.tooShort, { count: listing.min_rental_days })
        : listing.max_rental_days !== null && days > listing.max_rental_days
          ? formatMessage(lp.tooLong, { count: listing.max_rental_days })
          : rangeHasBusyDay(busyDays, start, end)
            ? lp.datesBusy
            : null;

  const quoteEnabled = days > 0 && !localProblem;
  const quote = useQuery({
    queryKey: ["quote", listing.id, start, end, fulfillment],
    queryFn: () =>
      request<Quote>(backendUrl("/bookings/quote"), {
        method: "POST",
        json: { listing_id: listing.id, start_date: start, end_date: end, fulfillment },
      }),
    enabled: quoteEnabled,
    retry: false,
    staleTime: 30_000,
  });

  const create = useMutation({
    mutationFn: (expected_total: number) =>
      request<Booking>(backendUrl("/bookings"), {
        method: "POST",
        json: {
          listing_id: listing.id,
          start_date: start,
          end_date: end,
          fulfillment,
          delivery_address: fulfillment === "DELIVERY" ? address.trim() : null,
          renter_note: note.trim() || null,
          expected_total,
        },
      }),
    onSuccess: (booking) => {
      toast.success(t.created);
      router.push(localePath(locale, `/bookings/${booking.id}`));
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) {
        router.push(loginHref);
        return;
      }
      if (error instanceof ApiError && error.code === "PRICE_CHANGED") {
        setFormError(t.priceChanged);
        void quote.refetch();
        return;
      }
      setFormError(errorMessage(error));
    },
  });

  const loginHref = `${localePath(locale, "/login")}?next=${encodeURIComponent(localePath(locale, `/listing/${listing.slug}`))}`;

  const submit = () => {
    setFormError(null);
    if (!quote.data) return;
    if (fulfillment === "DELIVERY" && address.trim().length < 5) {
      setFormError(t.addressTooShort);
      return;
    }
    create.mutate(quote.data.total_amount);
  };

  const fieldClass =
    "w-full rounded-xl border border-input bg-white px-3 py-2 text-sm outline-none transition focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30";

  return (
    <div className="grid gap-4">
      <p className="flex items-baseline gap-1.5">
        <span className="text-3xl font-extrabold">{formatUZS(listing.daily_price, locale)}</span>
        <span className="text-sm text-muted-foreground">{lp.perDay}</span>
      </p>

      <div>
        <p className="mb-2 text-sm font-semibold">{t.dates}</p>
        <div className="grid grid-cols-2 overflow-hidden rounded-2xl border">
          <label className="grid gap-0.5 border-r px-3 py-2">
            <span className="text-[0.7rem] text-muted-foreground">{dict.catalog.dateFrom}</span>
            <input
              type="date"
              min={today}
              value={start}
              onChange={(e) => {
                setStart(e.target.value);
                setFormError(null);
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
              onChange={(e) => {
                setEnd(e.target.value);
                setFormError(null);
              }}
              className="bg-transparent text-sm font-semibold outline-none"
            />
          </label>
        </div>
      </div>

      {listing.pickup_available && listing.delivery_available && (
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">{t.receive}</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["PICKUP", "DELIVERY"] as const).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={fulfillment === f}
                onClick={() => setFulfillment(f)}
                className={cn(
                  "rounded-xl border px-3 py-2 text-sm font-medium transition",
                  fulfillment === f ? "border-primary bg-accent text-primary" : "bg-white hover:border-primary/40",
                )}
              >
                {f === "PICKUP" ? t.pickup : t.delivery}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {fulfillment === "DELIVERY" && (
        <label className="grid gap-1.5 text-sm">
          <span className="font-semibold">{t.deliveryAddress}</span>
          <textarea
            rows={2}
            maxLength={300}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder={t.deliveryAddressPlaceholder}
            className={fieldClass}
          />
        </label>
      )}

      {days > 0 && !localProblem && (
        <label className="grid gap-1.5 text-sm">
          <span className="font-semibold">{t.note}</span>
          <textarea
            rows={2}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t.notePlaceholder}
            className={fieldClass}
          />
        </label>
      )}

      {days === 0 ? (
        <p className="text-sm text-muted-foreground">{t.pickDates}</p>
      ) : localProblem ? (
        <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{localProblem}</p>
      ) : quote.isPending ? (
        <p className="text-sm text-muted-foreground">{t.calculating}</p>
      ) : quote.isError ? (
        <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{errorMessage(quote.error)}</p>
      ) : (
        <dl className="grid gap-2 text-sm">
          <Row label={formatMessage(t.rental, { days: quote.data.days })} value={formatUZS(quote.data.rental_amount, locale)} />
          {quote.data.delivery_fee > 0 && <Row label={t.deliveryFee} value={formatUZS(quote.data.delivery_fee, locale)} />}
          <div className="mt-1 flex justify-between border-t pt-3 text-base font-bold">
            <dt>{t.totalDue}</dt>
            <dd>{formatUZS(quote.data.total_amount, locale)}</dd>
          </div>
          {quote.data.deposit_amount > 0 && (
            <>
              <Row label={t.deposit} value={formatUZS(quote.data.deposit_amount, locale)} />
              <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <InfoIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                {t.depositHint}
              </p>
            </>
          )}
        </dl>
      )}

      {quoteEnabled && quote.data && (
        <div className="rounded-2xl border p-3">
          <p className="mb-2 text-sm font-semibold">{dict.cancellation.title}</p>
          <CancellationPolicy tiers={quote.data.cancellation_policy} today={today} viewer="RENTER" paid={false} />
        </div>
      )}

      {formError && (
        <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{formError}</p>
      )}

      {viewer === "owner" ? (
        <p className="rounded-xl bg-muted px-3 py-2.5 text-center text-sm text-muted-foreground">{t.ownListing}</p>
      ) : viewer === "guest" ? (
        <Link href={loginHref} className={cn(buttonVariants({ size: "lg" }), "w-full")}>
          <LogInIcon />
          {t.loginToBook}
        </Link>
      ) : (
        <Button size="lg" className="w-full" disabled={!quote.data || !quoteEnabled || create.isPending} onClick={submit}>
          {t.submit}
        </Button>
      )}
      <p className="text-xs text-muted-foreground">{t.howItGoes}</p>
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
