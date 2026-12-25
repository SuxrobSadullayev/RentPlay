"use client";

import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { formatBps, policyRows, type CancellationTier, type PolicyRow, type Viewer } from "@/lib/bookings";
import { formatDay } from "@/lib/dates";
import { cn } from "@/lib/utils";

/**
 * Bekor qilish shartlari (TZ 9.5): qaysi kungacha necha foiz qaytadi. Pog'onalar doim API'dan — bron qilishdan oldin
 * `quote`dan, keyin esa bronning o'zidagi nusxadan (siyosat keyin o'zgarsa ham, bronniki o'zgarmaydi).
 */
export function CancellationPolicy({
  tiers,
  today,
  viewer,
  paid,
}: {
  tiers: readonly CancellationTier[];
  today: string;
  viewer: Viewer;
  paid: boolean;
}) {
  const { locale, dict } = useI18n();
  const t = dict.cancellation;

  const period = ({ from, to, startDay }: PolicyRow) => {
    if (to === today) return t.today;
    const date = formatDay(to, locale);
    if (from === null) return formatMessage(t.until, { date });
    if (from < to) return formatMessage(t.range, { from: formatDay(from, locale), to: date });
    return formatMessage(startDay ? t.startDay : t.onDay, { date });
  };

  return (
    <div className="grid gap-2 text-sm">
      <p className="text-muted-foreground">{viewer === "HOST" ? t.introHost : t.introRenter}</p>
      <dl className="grid gap-1.5">
        {policyRows(tiers, today).map((row) => (
          <div key={row.to} className="flex justify-between gap-3">
            <dt>{period(row)}</dt>
            <dd
              className={cn(
                "text-right font-semibold",
                row.refund_bps === 0 ? "text-rose-700" : row.refund_bps === 10_000 ? "text-emerald-700" : "text-amber-700",
              )}
            >
              {row.refund_bps === 0 ? t.noRefund : formatBps(row.refund_bps)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">
        {viewer === "HOST" ? t.fullHost : t.fullRenter}
        {!paid && ` ${t.freeBefore}`}
      </p>
    </div>
  );
}
