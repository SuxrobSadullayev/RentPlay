"use client";

import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import type { Booking, Viewer } from "@/lib/bookings";
import { formatUZS } from "@/lib/format";

/**
 * To'langan, keyin yopilgan bronda pul nima bo'ldi: qancha qaytadi, admin yubordimi, host'ga qancha qoldi.
 * `refund_amount = null` — bunday bron emas (to'lanmagan, davom etyapti yoki odatdagidek yakunlangan).
 */
export function RefundSummary({ booking: b, viewer }: { booking: Booking; viewer: Viewer }) {
  const { locale, dict } = useI18n();
  const t = dict.refund;
  if (b.refund_amount === null) return null;

  const amount = formatUZS(b.refund_amount, locale);
  const host = viewer === "HOST";
  const sent = b.status === "REFUNDED";
  const lead =
    b.refund_amount === 0 ? (host ? t.noneHost : t.noneRenter)
    : sent ? (host ? t.sentHost : t.sentRenter)
    : host ? t.pendingHost
    : t.pendingRenter;
  const kept = b.total_amount - b.refund_amount;

  return (
    <section className="rounded-3xl border bg-white p-5 shadow-sm">
      <h2 className="font-bold">{t.title}</h2>
      <p className="mt-2 text-sm font-medium">{formatMessage(lead, { amount })}</p>
      <dl className="mt-4 grid gap-2.5 text-sm sm:max-w-md">
        <Row label={t.paid} value={formatUZS(b.total_amount, locale)} />
        {b.refund_amount > 0 && <Row label={sent ? t.returnedDone : t.returned} value={amount} />}
        {kept > 0 && <Row label={t.kept} value={formatUZS(kept, locale)} />}
        {b.host_final_payout_amount !== null && <Row label={t.hostKeeps} value={formatUZS(b.host_final_payout_amount, locale)} />}
      </dl>
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}
