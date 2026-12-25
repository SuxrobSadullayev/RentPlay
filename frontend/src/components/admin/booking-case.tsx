"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangleIcon, ArrowLeftIcon, ReceiptIcon, ScaleIcon } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { AdminCard, Fields, LoadError, PersonLink, Pill, ReasonDialog, useAdminMutation } from "@/components/admin/admin-ui";
import { StatusBadge } from "@/components/booking/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { backendUrl, request } from "@/lib/api/browser";
import { canMarkRefunded, isOwnCase, type AdminBookingDetail, type AdminPayment } from "@/lib/admin";
import { closedBy } from "@/lib/bookings";
import { formatDateTime, formatDay } from "@/lib/dates";
import { formatUZS } from "@/lib/format";
import { formatUzPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

export const adminBookingKey = (id: string) => ["admin", "booking", id] as const;

/** TZ 16.4: bronni to'liq ko'rish — ishtirokchilar, hisob, holatlar tarixi, to'lovlar, nizo va qo'lda qaytarish. */
export function BookingCase({ bookingId, actorId }: { bookingId: string; actorId: string }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.bookings;
  const booking = useQuery({
    queryKey: adminBookingKey(bookingId),
    queryFn: () => request<AdminBookingDetail>(backendUrl(`/admin/bookings/${bookingId}`)),
  });

  return (
    <div className="space-y-6">
      <Link href={localePath(locale, "/admin/bookings")} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        {t.back}
      </Link>
      {booking.isError ? (
        <LoadError onRetry={() => void booking.refetch()} />
      ) : !booking.data ? (
        <Skeleton className="h-96 rounded-3xl" />
      ) : (
        <BookingBody booking={booking.data} actorId={actorId} />
      )}
    </div>
  );
}

function BookingBody({ booking: b, actorId }: { booking: AdminBookingDetail; actorId: string }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.bookings;
  const f = t.fields;
  const money: [string, ReactNode][] = [
    [f.daily, formatUZS(b.daily_price, locale)],
    [`${f.rental} (${f.days.replace("{n}", String(b.days))})`, formatUZS(b.rental_amount, locale)],
    [f.delivery, formatUZS(b.delivery_fee, locale)],
    [f.total, <strong key="total">{formatUZS(b.total_amount, locale)}</strong>],
    [f.commission, b.commission_amount === null ? "—" : formatUZS(b.commission_amount, locale)],
    [f.payout, b.host_payout_amount === null ? "—" : formatUZS(b.host_payout_amount, locale)],
    [f.deposit, formatUZS(b.deposit_amount, locale)],
    [f.depositStatus, dict.deposit.statuses[b.deposit_status]],
  ];
  if (b.refund_amount !== null) money.push([f.refund, <strong key="refund">{formatUZS(b.refund_amount, locale)}</strong>]);
  if (b.host_final_payout_amount !== null) money.push([f.finalPayout, formatUZS(b.host_final_payout_amount, locale)]);
  const dates: [string, ReactNode][] = [
    [f.dates, `${formatDay(b.start_date, locale)} – ${formatDay(b.end_date, locale)} · ${f.days.replace("{n}", String(b.days))}`],
    [t.fulfillment[b.fulfillment], b.fulfillment === "DELIVERY" ? (b.delivery_address ?? "—") : (b.contacts?.pickup_address ?? "—")],
  ];
  if (b.expires_at) dates.push([f.expires, formatDateTime(b.expires_at, locale)]);
  if (b.handed_over_at) dates.push([f.handedOver, formatDateTime(b.handed_over_at, locale)]);
  if (b.returned_at) dates.push([f.returned, formatDateTime(b.returned_at, locale)]);
  if (b.completed_at) dates.push([f.completed, formatDateTime(b.completed_at, locale)]);

  const closed = closedBy(b);
  const closedText =
    closed === "RENTER" || closed === "HOST" ? t.cancel.replace("{party}", dict.bookings.actors[closed]) : closed && dict.bookings.closedBy[closed];
  const notes = [
    b.rejection_reason && t.rejection.replace("{reason}", b.rejection_reason),
    closedText && `${closedText}${b.cancel_reason ? ` — ${b.cancel_reason}` : ""}`,
    b.late_days > 0 && t.lateDays.replace("{n}", String(b.late_days)),
    b.damage_report && t.damage.replace("{text}", b.damage_report),
  ].filter((x): x is string => Boolean(x));

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-6">
        <AdminCard>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-2xl font-extrabold break-words">{b.listing.title}</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {dict.admin.bookings.columns.created}: {formatDateTime(b.created_at, locale)}
              </p>
            </div>
            <StatusBadge status={b.status} />
          </div>
          {notes.length > 0 && (
            <ul className="mt-4 space-y-1 rounded-xl bg-slate-50 px-3 py-2 text-sm">
              {notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}
          {b.renter_note && (
            <p className="mt-4 text-sm">
              <span className="text-muted-foreground">{t.renterNote}:</span> {b.renter_note}
            </p>
          )}
        </AdminCard>
        <RefundNotice booking={b} own={isOwnCase(actorId, b.renter.id, b.host.id)} />
        {b.dispute_id && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            <p className="inline-flex items-center gap-2 font-medium">
              <ScaleIcon className="size-4" aria-hidden />
              {t.dispute}
            </p>
            <Link href={localePath(locale, `/admin/disputes/${b.dispute_id}`)} className={buttonVariants({ variant: "outline", size: "sm" })}>
              {t.openDispute}
            </Link>
          </div>
        )}
        <AdminCard title={t.money}>
          <Fields rows={money} />
        </AdminCard>
        <AdminCard title={f.dates}>
          <Fields rows={dates} />
        </AdminCard>
        <Timeline booking={b} />
      </div>
      <div className="space-y-6 xl:sticky xl:top-24 xl:self-start">
        <AdminCard title={t.parties}>
          <dl className="space-y-3 text-sm">
            {([["renter", b.renter, b.contacts?.renter_phone], ["host", b.host, b.contacts?.host_phone]] as const).map(([role, user, phone]) => (
              <div key={role}>
                <dt className="text-muted-foreground">{t[role]}</dt>
                <dd className="mt-0.5">
                  <PersonLink user={user} />
                  {phone && <span className="block tabular-nums">{formatUzPhone(phone)}</span>}
                </dd>
              </div>
            ))}
          </dl>
          {!b.contacts && <p className="mt-3 text-xs text-muted-foreground">{t.contactsHidden}</p>}
          <div className="mt-4 flex flex-col gap-2">
            <Link href={localePath(locale, `/admin/listings/${b.listing.id}`)} className={buttonVariants({ variant: "outline", size: "sm" })}>
              {t.listingAdmin}
            </Link>
            <Link href={localePath(locale, `/admin/bookings?listing_id=${b.listing.id}`)} className={buttonVariants({ variant: "ghost", size: "sm" })}>
              {t.listingBookings}
            </Link>
          </div>
        </AdminCard>
        <Payments payments={b.payments} />
      </div>
    </div>
  );
}

/**
 * REFUND_PENDING: admin aynan `refund_amount`ni yuboradi, keyin shu yerda qaytarish raqami bilan belgilaydi. Payme
 * kabinetidan faqat to'liq summa qaytariladi (qismanini backend rad etadi), shuning uchun ko'rsatma ikki xil.
 */
function RefundNotice({ booking, own }: { booking: AdminBookingDetail; own: boolean }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.bookings;
  const [open, setOpen] = useState(false);
  const refund = useAdminMutation({
    fn: (reference: string) =>
      request(backendUrl(`/admin/bookings/${booking.id}/mark-refunded`), { method: "POST", json: { reference } }),
    success: t.refunded,
    invalidate: [adminBookingKey(booking.id), ["admin", "bookings"], ["admin", "payments"], ["admin", "payment"]],
    onSuccess: () => setOpen(false),
  });
  if (booking.refund_amount === null) return null;
  const amount = formatUZS(booking.refund_amount, locale);
  if (booking.status === "REFUNDED") {
    return <p className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-900">{t.refundSent.replace("{amount}", amount)}</p>;
  }
  if (!canMarkRefunded(booking.status)) return null;
  const partial = booking.refund_amount < booking.total_amount;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="flex max-w-xl items-start gap-2">
        <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        {(partial ? t.refundPendingPartial : t.refundPendingFull).replace("{amount}", amount).replace("{total}", formatUZS(booking.total_amount, locale))}
      </p>
      {own ? (
        <p className="text-xs">{dict.admin.ownCase}</p>
      ) : (
        <Button size="sm" onClick={() => setOpen(true)}>
          <ReceiptIcon />
          {t.markRefunded}
        </Button>
      )}
      <ReasonDialog
        open={open}
        kind="refund"
        title={t.refundTitle}
        text={t.refundText.replace("{amount}", amount)}
        label={t.refundReference}
        confirmLabel={t.markRefunded}
        pending={refund.isPending}
        onConfirm={(reference) => refund.mutate(reference)}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}

function Timeline({ booking }: { booking: AdminBookingDetail }) {
  const { locale, dict } = useI18n();
  return (
    <AdminCard title={dict.admin.bookings.timeline}>
      <ol className="space-y-3 border-l-2 border-slate-100 pl-4 text-sm">
        {booking.events.map((e, i) => (
          <li key={`${e.created_at}-${i}`} className="relative">
            <span className="absolute top-1.5 -left-[1.4rem] size-2.5 rounded-full bg-primary/70" aria-hidden />
            <p className="font-medium">
              {e.from_status ? `${dict.bookings.statuses[e.from_status]} → ` : ""}
              {dict.bookings.statuses[e.to_status]}
            </p>
            <p className="text-xs text-muted-foreground">
              {dict.bookings.actors[e.actor]} · {formatDateTime(e.created_at, locale)}
            </p>
            {e.note && <p className="mt-0.5 text-muted-foreground">{e.note}</p>}
          </li>
        ))}
      </ol>
    </AdminCard>
  );
}

export function paymentTone(status: string): "ok" | "wait" | "problem" | "closed" {
  if (status === "SUCCESS") return "ok";
  if (status === "CREATED" || status === "PENDING" || status === "REFUND_PENDING") return "wait";
  if (status === "FAILED") return "problem";
  return "closed";
}

function Payments({ payments }: { payments: AdminPayment[] }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.payments;
  return (
    <AdminCard title={dict.admin.bookings.payments}>
      {payments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{dict.admin.bookings.noPayments}</p>
      ) : (
        <ul className="space-y-2">
          {payments.map((p) => (
            <li key={p.id}>
              <Link
                href={localePath(locale, `/admin/payments/${p.id}`)}
                className={cn("flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm transition hover:border-primary/40")}
              >
                <span>
                  <span className="block font-semibold tabular-nums">{formatUZS(p.amount, locale)}</span>
                  <span className="text-xs text-muted-foreground">
                    {p.provider} · {formatDateTime(p.created_at, locale)}
                  </span>
                </span>
                <Pill tone={paymentTone(p.status)}>{t.statuses[p.status] ?? p.status}</Pill>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AdminCard>
  );
}
