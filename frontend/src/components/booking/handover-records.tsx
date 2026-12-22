"use client";

import { AlertTriangleIcon, CheckCircle2Icon, ClockIcon } from "lucide-react";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { formatDateTime } from "@/lib/dates";
import { kitDifferences, type HandoverRecord, type Kit, type KitField } from "@/lib/handover";

/**
 * Dalolatnomalar (TZ 11.3–11.4): rasmlar, komplekt, holat, kim yaratgani va tasdiq.
 * Solishtirish: topshirish ↔ e'londagi komplekt, qaytarish ↔ topshirishdagi komplekt.
 * `listingKit` bo'lmasa (e'lon yashirilgan va h.k.), backend bergan tayyor matn ko'rsatiladi.
 */
export function HandoverRecords({ records, listingKit }: { records: HandoverRecord[]; listingKit: Kit | null }) {
  const { locale, dict } = useI18n();
  const t = dict.handover;
  const handover = records.find((r) => r.kind === "HANDOVER") ?? null;

  const label: Record<KitField, string> = {
    controllers_count: t.fields.controllers,
    has_hdmi_cable: t.fields.hdmi,
    has_power_cable: t.fields.power,
    has_charging_cable: t.fields.charging,
  };
  const show = (v: number | boolean) => (typeof v === "boolean" ? (v ? t.present : t.absent) : String(v));

  return (
    <div className="grid gap-5">
      {records.map((r) => {
        const reference = r.kind === "HANDOVER" ? listingKit : handover;
        const diffs = reference
          ? kitDifferences(r, reference).map((d) => formatMessage(t.difference, { label: label[d.field], expected: show(d.expected), actual: show(d.actual) }))
          : r.differences;
        return (
          <article key={r.id} className="grid gap-3 rounded-2xl border p-4">
            <header className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">{t.kinds[r.kind]}</h3>
              <span className="text-xs text-muted-foreground">
                {formatMessage(t.createdBy, { party: dict.bookings.actors[r.created_by], date: formatDateTime(r.created_at, locale) })}
              </span>
            </header>

            <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">
              {r.photos.map((p, i) => (
                <li key={p.url} className="aspect-square overflow-hidden rounded-lg bg-muted">
                  {/* Imzolangan havola (1 soat) — next/image uni keshlab qo'ymasin, shuning uchun oddiy <img>. */}
                  <a href={p.url} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element -- imzolangan, muddatli havola */}
                    <img src={p.url} alt={formatMessage(t.photoAlt, { n: i + 1 })} loading="lazy" className="size-full object-cover transition hover:scale-105" />
                  </a>
                </li>
              ))}
            </ul>

            <dl className="grid gap-1.5 text-sm sm:grid-cols-2">
              {(Object.keys(label) as KitField[]).map((f) => (
                <div key={f} className="flex justify-between gap-3 rounded-lg bg-muted/60 px-3 py-1.5">
                  <dt className="text-muted-foreground">{label[f]}</dt>
                  <dd className="font-medium">{show(r[f])}</dd>
                </div>
              ))}
            </dl>
            <p className="text-sm">
              <span className="text-muted-foreground">{t.fields.note}: </span>
              {r.condition_note}
            </p>

            {(reference || r.differences.length > 0) && (
              <div className="text-sm">
                <p className="mb-1 text-xs text-muted-foreground">{r.kind === "HANDOVER" ? t.vsListing : t.vsHandover}</p>
                {diffs.length === 0 ? (
                  <p className="inline-flex items-center gap-1.5 text-emerald-700">
                    <CheckCircle2Icon className="size-4" aria-hidden />
                    {t.match}
                  </p>
                ) : (
                  <ul className="grid gap-1">
                    {diffs.map((d) => (
                      <li key={d} className="inline-flex items-center gap-1.5 text-amber-700">
                        <AlertTriangleIcon className="size-4 shrink-0" aria-hidden />
                        {d}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <footer className="flex flex-wrap gap-3 text-xs">
              {r.confirmed_at ? (
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <CheckCircle2Icon className="size-3.5" aria-hidden />
                  {formatMessage(t.confirmedAt, { date: formatDateTime(r.confirmed_at, locale) })}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-muted-foreground">
                  <ClockIcon className="size-3.5" aria-hidden />
                  {t.notConfirmed}
                </span>
              )}
              {r.late_days > 0 && <span className="font-medium text-rose-700">{formatMessage(t.lateDays, { count: r.late_days })}</span>}
            </footer>
          </article>
        );
      })}
    </div>
  );
}
