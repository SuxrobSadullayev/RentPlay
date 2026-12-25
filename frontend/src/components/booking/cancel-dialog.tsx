"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangleIcon, InfoIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Field, fieldAria } from "@/components/auth/field";
import { textareaClass } from "@/components/host/form-steps";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";
import { ApiError } from "@/lib/api/errors";
import { CANCEL_REASON, formatBps, type Booking, type CancelIn, type CancelQuote, type Viewer } from "@/lib/bookings";
import { formatDay } from "@/lib/dates";
import { formatUZS } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useBookingError } from "./use-booking-error";

const isRefundChanged = (error: unknown) => error instanceof ApiError && error.code === "REFUND_CHANGED";

type Props = {
  booking: Booking;
  viewer: Viewer;
  /** Konsol shu kun oxirigacha topshirilishi kerak (YYYY-MM-DD). */
  handoverDay: string;
  /** Topshirish kuni keldimi: "u kelmadi" deb bekor qilib qo'ymaslik uchun maslahat ko'rsatiladi. */
  handoverDayCame: boolean;
  onDone: (updated: Booking) => void;
  onClose: () => void;
};

/**
 * Bronni bekor qilish (TZ 9.5). To'lovgacha — oddiy tasdiq. To'langan bronda avval qancha pul qaytishi backend'dan
 * so'raladi va aynan o'sha summa `expected_refund` bo'lib yuboriladi: foydalanuvchi ko'rmagan shartga rozi bo'lmaydi.
 */
export function CancelDialog({ open, ...props }: Props & { open: boolean }) {
  const { dict } = useI18n();
  return (
    <Dialog open={open} onOpenChange={(next) => !next && props.onClose()}>
      <DialogContent showCloseButton={false} className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{dict.bookings.cancel}</DialogTitle>
          <DialogDescription>
            {props.booking.status === "PAID" ? dict.cancellation.paidIntro : dict.bookings.cancelConfirm}
          </DialogDescription>
        </DialogHeader>
        {/* Oyna ochiq turganda to'lov o'tib qolsa, bron yangilanadi va shu yerning o'zida summali ko'rinishga o'tadi. */}
        {open && (props.booking.status === "PAID" ? <PaidCancel {...props} /> : <UnpaidCancel {...props} />)}
      </DialogContent>
    </Dialog>
  );
}

const sendCancel = (bookingId: string, json?: CancelIn) =>
  request<Booking>(backendUrl(`/bookings/${bookingId}/cancel`), { method: "POST", json });

function UnpaidCancel({ booking, onDone, onClose }: Props) {
  const { dict } = useI18n();
  const cancel = useMutation({
    mutationFn: () => sendCancel(booking.id),
    onSuccess: onDone,
    onError: useBookingError(booking.id),
  });
  return (
    <DialogFooter>
      <Button variant="ghost" onClick={onClose}>{dict.bookings.back}</Button>
      <Button variant="destructive" disabled={cancel.isPending} onClick={() => cancel.mutate()}>{dict.bookings.confirm}</Button>
    </DialogFooter>
  );
}

function PaidCancel({ booking, viewer, handoverDay, handoverDayCame, onDone, onClose }: Props) {
  const { locale, dict } = useI18n();
  const t = dict.cancellation;
  const errorMessage = useErrorMessage();
  const onBookingError = useBookingError(booking.id);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | undefined>();

  // Hech qachon keshdan emas: pog'ona yarim tunda o'zgaradi, eski summani ko'rsatib bo'lmaydi.
  const quote = useQuery({
    queryKey: ["cancel-quote", booking.id],
    queryFn: async () => {
      try {
        return await request<CancelQuote>(backendUrl(`/bookings/${booking.id}/cancel-quote`));
      } catch (error) {
        // 409 — bu bronni endi bekor qilib bo'lmaydi: bron qayta yuklanadi va oyna yopiladi.
        if (error instanceof ApiError && error.status === 409) onBookingError(error);
        throw error;
      }
    },
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });

  const cancel = useMutation({
    mutationFn: (json: CancelIn) => sendCancel(booking.id, json),
    onSuccess: onDone,
    onError: (error) => {
      // Summa o'zgargan — bekor qilinmadi: yangi summani ko'rsatib, qaytadan tasdiq so'raymiz.
      if (isRefundChanged(error)) void quote.refetch();
      else onBookingError(error);
    },
  });

  const q = quote.isFetching ? undefined : quote.data;
  const host = viewer === "HOST";
  const loss = !host && q !== undefined && q.kept_amount > 0;

  const submit = () => {
    if (!q) return;
    const text = reason.trim();
    if (q.reason_required && text.length < CANCEL_REASON.min) {
      setReasonError(dict.bookings.reasonTooShort);
      return;
    }
    setReasonError(undefined);
    cancel.mutate({ expected_refund: q.refund_amount, ...(q.reason_required && { reason: text }) });
  };

  return (
    <>
      {handoverDayCame && (
        <p className="flex items-start gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          {host ? t.noShowHint : formatMessage(t.waitHint, { date: formatDay(handoverDay, locale) })}
        </p>
      )}

      {isRefundChanged(cancel.error) && (
        <p role="alert" className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">{errorMessage(cancel.error)}</p>
      )}

      <div aria-live="polite">
        {q ? (
          <div
            className={cn(
              "grid gap-3 rounded-2xl border p-4 text-sm",
              loss ? "border-rose-200 bg-rose-50 text-rose-900" : host ? "border-amber-200 bg-amber-50 text-amber-900" : "border-emerald-200 bg-emerald-50 text-emerald-900",
            )}
          >
            {(loss || host) && (
              <p className="flex items-start gap-2 font-semibold">
                <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                {host ? t.hostFull : q.refund_amount === 0 ? t.lossAll : t.lossPart}
              </p>
            )}
            <dl className="grid gap-1.5">
              <Amount label={host ? t.toRenter : t.toYou}>
                {formatUZS(q.refund_amount, locale)} ({formatBps(q.refund_bps)})
              </Amount>
              {q.kept_amount > 0 && <Amount label={t.notReturned}>{formatUZS(q.kept_amount, locale)}</Amount>}
            </dl>
            {!host && q.refund_amount > 0 && <p className="text-xs">{t.adminSends}</p>}
          </div>
        ) : quote.isError && !quote.isFetching ? (
          <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-800">{errorMessage(quote.error)}</p>
        ) : (
          <div>
            <p className="sr-only">{t.loading}</p>
            <Skeleton className="h-24 rounded-2xl" />
          </div>
        )}
      </div>

      {q?.reason_required && (
        <Field id="cancel-reason" label={t.reason} error={reasonError}>
          <textarea
            {...fieldAria("cancel-reason", reasonError)}
            rows={3}
            maxLength={CANCEL_REASON.max}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t.reasonPlaceholder}
            className={cn(textareaClass, "min-h-20")}
          />
        </Field>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>{t.keep}</Button>
        <Button variant="destructive" disabled={!q || cancel.isPending} onClick={submit}>
          {loss ? t.confirmLoss : t.confirm}
        </Button>
      </DialogFooter>
    </>
  );
}

function Amount({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt>{label}</dt>
      <dd className="text-right font-bold">{children}</dd>
    </div>
  );
}
