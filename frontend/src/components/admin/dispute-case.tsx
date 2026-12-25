"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, GavelIcon, HandIcon, ScaleIcon } from "lucide-react";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { AdminCard, ConfirmDialog, Fields, LoadError, PersonLink, Pill, useAdminMutation } from "@/components/admin/admin-ui";
import { DISPUTE_TONE } from "@/components/admin/disputes-list";
import { HandoverRecords } from "@/components/booking/handover-records";
import { StatusBadge } from "@/components/booking/status-badge";
import { selectClass, textareaClass } from "@/components/host/form-steps";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { backendUrl, request } from "@/lib/api/browser";
import {
  bookingOutcomes,
  DECISION_LIMITS,
  disputeActions,
  isOwnCase,
  RESOLUTIONS,
  resolvePayload,
  resolveProblems,
  type AdminDispute,
  type AdminListing,
  type DisputeCase as Case,
  type ResolveErrors,
  type ResolveForm,
} from "@/lib/admin";
import { formatDateTime, formatDay } from "@/lib/dates";
import { formatUZS } from "@/lib/format";
import type { Kit } from "@/lib/handover";

const caseKey = (id: string) => ["admin", "dispute", id] as const;

/**
 * TZ 16.5: nizoni ko'rib chiqish — tavsif, ikki tomonning dalillari, dalolatnomalar (komplekt farqlari bilan),
 * tarix, bron va depozit. Admin avval nizoni oladi (UNDER_REVIEW), keyin qaror chiqaradi.
 */
export function DisputeCase({ disputeId, adminId }: { disputeId: string; adminId: string }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.disputes;
  const data = useQuery({
    queryKey: caseKey(disputeId),
    queryFn: () => request<Case>(backendUrl(`/admin/disputes/${disputeId}`)),
  });
  // Topshirish dalolatnomasini e'londagi komplekt bilan solishtirish uchun (yuklanmasa — backend matni).
  const listingId = data.data?.booking.listing.id;
  const listing = useQuery({
    queryKey: ["admin", "listing", listingId],
    queryFn: () => request<AdminListing>(backendUrl(`/admin/listings/${listingId}`)),
    enabled: Boolean(listingId),
  });
  const kit: Kit | null = listing.data
    ? {
        controllers_count: listing.data.controllers_count,
        has_hdmi_cable: listing.data.has_hdmi_cable,
        has_power_cable: listing.data.has_power_cable,
        has_charging_cable: listing.data.has_charging_cable,
      }
    : null;

  return (
    <div className="space-y-6">
      <Link href={localePath(locale, "/admin/disputes")} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        {t.back}
      </Link>
      {data.isError ? (
        <LoadError onRetry={() => void data.refetch()} />
      ) : !data.data ? (
        <Skeleton className="h-96 rounded-3xl" />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 space-y-6">
            <Summary dispute={data.data.dispute} />
            <Evidence dispute={data.data.dispute} />
            <AdminCard title={t.handovers}>
              {data.data.handovers.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t.noHandovers}</p>
              ) : (
                <HandoverRecords records={data.data.handovers} listingKit={kit} />
              )}
            </AdminCard>
            <History dispute={data.data.dispute} />
          </div>
          <div className="space-y-6 xl:sticky xl:top-24 xl:self-start">
            <Actions data={data.data} adminId={adminId} />
            <BookingSummary data={data.data} />
          </div>
        </div>
      )}
    </div>
  );
}

function Summary({ dispute: d }: { dispute: AdminDispute }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.disputes;
  return (
    <AdminCard>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="inline-flex items-center gap-2 text-2xl font-extrabold">
            <ScaleIcon className="size-6 text-rose-600" aria-hidden />
            {dict.dispute.categories[d.category]}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t.openedBy.replace("{party}", dict.bookings.actors[d.opened_by]).replace("{date}", formatDateTime(d.created_at, locale))}
          </p>
        </div>
        <Pill tone={DISPUTE_TONE[d.status]}>{t.statuses[d.status]}</Pill>
      </div>
      <h2 className="mt-5 mb-1 text-sm font-semibold">{t.description}</h2>
      <p className="text-sm whitespace-pre-line">{d.description}</p>
      {d.claimed_amount != null && <p className="mt-3 text-sm font-medium">{t.claimed.replace("{amount}", formatUZS(d.claimed_amount, locale))}</p>}
      {d.status === "RESOLVED" && (
        <div className="mt-5 grid gap-1.5 rounded-2xl bg-emerald-50 p-4 text-sm">
          <p className="font-semibold">
            {dict.dispute.decision}
            {d.resolution ? ` — ${dict.dispute.resolutions[d.resolution]}` : ""}
          </p>
          {d.decision && <p className="whitespace-pre-line">{d.decision}</p>}
          {d.deposit_decision && <p>{dict.dispute.depositDecisions[d.deposit_decision]}</p>}
          {d.awarded_amount != null && <p>{dict.dispute.awarded.replace("{amount}", formatUZS(d.awarded_amount, locale))}</p>}
          {d.resolved_at && <p className="text-xs text-muted-foreground">{t.resolvedAt.replace("{date}", formatDateTime(d.resolved_at, locale))}</p>}
        </div>
      )}
    </AdminCard>
  );
}

function Evidence({ dispute }: { dispute: AdminDispute }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.disputes;
  return (
    <AdminCard title={t.evidence}>
      {dispute.evidence.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t.noEvidence}</p>
      ) : (
        <ul className="grid gap-2">
          {dispute.evidence.map((e) => (
            <li key={e.id} className="flex gap-3 rounded-xl bg-muted/60 p-3 text-sm">
              {e.image && (
                <a href={e.image.url} target="_blank" rel="noopener noreferrer" aria-label={dict.dispute.evidencePhoto} className="size-20 shrink-0 overflow-hidden rounded-lg bg-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element -- imzolangan, muddatli havola: next/image keshlamasin */}
                  <img src={e.image.url} alt="" loading="lazy" className="size-full object-cover" />
                </a>
              )}
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">
                  {dict.bookings.actors[e.party]} · {formatDateTime(e.created_at, locale)}
                </p>
                {e.note && <p className="whitespace-pre-line">{e.note}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </AdminCard>
  );
}

function History({ dispute }: { dispute: AdminDispute }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.disputes;
  return (
    <AdminCard title={t.history}>
      <ol className="space-y-3 border-l-2 border-slate-100 pl-4 text-sm">
        {dispute.events.map((e, i) => (
          <li key={`${e.created_at}-${i}`} className="relative">
            <span className="absolute top-1.5 -left-[1.4rem] size-2.5 rounded-full bg-primary/70" aria-hidden />
            <p className="font-medium">{t.eventActions[e.action] ?? e.action}</p>
            <p className="text-xs text-muted-foreground">{formatDateTime(e.created_at, locale)}</p>
            {e.note && <p className="mt-0.5 whitespace-pre-line text-muted-foreground">{e.note}</p>}
          </li>
        ))}
      </ol>
    </AdminCard>
  );
}

function BookingSummary({ data }: { data: Case }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.bookings;
  const b = data.booking;
  const rows: [string, ReactNode][] = [
    [t.renter, <PersonLink key="r" user={b.renter} />],
    [t.host, <PersonLink key="h" user={b.host} />],
    [t.fields.dates, `${formatDay(b.start_date, locale)} – ${formatDay(b.end_date, locale)}`],
    [t.fields.total, formatUZS(b.total_amount, locale)],
    [t.fields.deposit, formatUZS(b.deposit_amount, locale)],
    [t.fields.depositStatus, dict.deposit.statuses[b.deposit_status]],
  ];
  if (b.refund_amount !== null) rows.push([t.fields.refund, formatUZS(b.refund_amount, locale)]);
  return (
    <AdminCard title={dict.admin.disputes.booking}>
      <p className="mb-3 font-medium">{b.listing.title}</p>
      <StatusBadge status={b.status} />
      <div className="mt-4">
        <Fields rows={rows} single />
      </div>
      <Link href={localePath(locale, `/admin/bookings/${b.id}`)} className={buttonVariants({ variant: "outline", size: "sm", className: "mt-4 w-full" })}>
        {dict.admin.disputes.openBooking}
      </Link>
    </AdminCard>
  );
}

function Actions({ data, adminId }: { data: Case; adminId: string }) {
  const { dict } = useI18n();
  const t = dict.admin.disputes;
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<"take" | "resolve" | null>(null);
  const d = data.dispute;
  const actions = disputeActions(d, adminId);
  const invalidate = [caseKey(d.id), ["admin", "disputes"], ["admin", "booking", d.booking_id], ["admin", "bookings"]];
  const onDone = (updated: AdminDispute) => {
    queryClient.setQueryData<Case>(caseKey(d.id), (old) => (old ? { ...old, dispute: updated } : old));
    setDialog(null);
  };
  const take = useAdminMutation({
    fn: () => request<AdminDispute>(backendUrl(`/admin/disputes/${d.id}/take`), { method: "POST" }),
    success: t.taken,
    invalidate,
    onSuccess: onDone,
  });

  return (
    <AdminCard title={t.actionsTitle}>
      {d.status !== "RESOLVED" && isOwnCase(adminId, data.booking.renter.id, data.booking.host.id) ? (
        <p className="text-sm text-muted-foreground">{dict.admin.ownCase}</p>
      ) : actions.take ? (
        <Button className="w-full" onClick={() => setDialog("take")}>
          <HandIcon />
          {t.take}
        </Button>
      ) : actions.resolve ? (
        <Button className="w-full" onClick={() => setDialog("resolve")}>
          <GavelIcon />
          {t.resolve}
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">{actions.otherAdmin ? t.otherAdmin : t.resolvedNote}</p>
      )}
      <ConfirmDialog
        open={dialog === "take"}
        title={t.takeTitle}
        text={t.takeText}
        confirmLabel={t.take}
        pending={take.isPending}
        onConfirm={() => take.mutate(undefined)}
        onClose={() => setDialog(null)}
      />
      <Dialog open={dialog === "resolve"} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          {dialog === "resolve" && <ResolveFormView data={data} invalidate={invalidate} onDone={onDone} onClose={() => setDialog(null)} />}
        </DialogContent>
      </Dialog>
    </AdminCard>
  );
}

const EMPTY: ResolveForm = {
  resolution: "",
  outcome: "",
  refundPartial: false,
  refund: "",
  depositDecision: "",
  awarded: "",
  decision: "",
};

function ResolveFormView({
  data,
  invalidate,
  onDone,
  onClose,
}: {
  data: Case;
  invalidate: (readonly unknown[])[];
  onDone: (updated: AdminDispute) => void;
  onClose: () => void;
}) {
  const { locale, dict } = useI18n();
  const t = dict.admin.disputes;
  const id = useId();
  const [form, setForm] = useState<ResolveForm>(EMPTY);
  const [errors, setErrors] = useState<ResolveErrors>({});
  const depositDisputed = data.booking.deposit_status === "DISPUTED";
  const deposit = data.booking.deposit_amount;
  const total = data.booking.total_amount;
  const resolve = useAdminMutation({
    fn: () =>
      request<AdminDispute>(backendUrl(`/admin/disputes/${data.dispute.id}/resolve`), {
        method: "POST",
        json: resolvePayload(form, depositDisputed),
      }),
    success: t.resolved,
    invalidate,
    onSuccess: onDone,
  });
  const set = <K extends keyof ResolveForm>(key: K, value: ResolveForm[K]) => setForm((f) => ({ ...f, [key]: value }));
  const error = (key: keyof ResolveErrors) => {
    const code = errors[key];
    if (!code) return null;
    const text = code === "range" ? t.errors.range.replace("{max}", formatUZS(key === "refund" ? total : deposit, locale)) : t.errors[code];
    return (
      <p id={`${id}-${key}-error`} role="alert" className="text-sm text-destructive">
        {text}
      </p>
    );
  };
  const describedBy = (key: keyof ResolveErrors) => (errors[key] ? `${id}-${key}-error` : undefined);

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const found = resolveProblems(form, { depositDisputed, depositAmount: deposit, totalAmount: total });
        setErrors(found);
        if (Object.keys(found).length === 0) resolve.mutate(undefined);
      }}
      className="grid gap-4"
    >
      <DialogHeader>
        <DialogTitle>{t.resolveTitle}</DialogTitle>
        <DialogDescription>{t.resolveText}</DialogDescription>
      </DialogHeader>

      <div className="grid gap-2">
        <Label htmlFor={`${id}-resolution`}>{t.resolution}</Label>
        <select
          id={`${id}-resolution`}
          className={selectClass}
          value={form.resolution}
          aria-invalid={errors.resolution ? true : undefined}
          aria-describedby={describedBy("resolution")}
          onChange={(e) => set("resolution", e.target.value as ResolveForm["resolution"])}
        >
          <option value="">{t.pick}</option>
          {RESOLUTIONS.map((r) => (
            <option key={r} value={r}>{dict.dispute.resolutions[r]}</option>
          ))}
        </select>
        {error("resolution")}
      </div>

      <fieldset className="grid gap-2" aria-describedby={describedBy("outcome")}>
        <legend className="mb-1 text-sm font-medium">{t.outcome}</legend>
        {bookingOutcomes(data.dispute.category).map((o) => (
          <label key={o} className="flex items-start gap-2 text-sm">
            <input type="radio" name={`${id}-outcome`} value={o} checked={form.outcome === o} onChange={() => set("outcome", o)} className="mt-1 accent-primary" />
            <span>
              {t.outcomes[o]}
              <span className="block text-xs text-muted-foreground">{t.outcomeHints[o]}</span>
            </span>
          </label>
        ))}
        {error("outcome")}
      </fieldset>

      {form.outcome === "REFUND_PENDING" && (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">{t.refundSize}</legend>
          {([false, true] as const).map((partial) => (
            <label key={String(partial)} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name={`${id}-refund-size`}
                value={partial ? "partial" : "full"}
                checked={form.refundPartial === partial}
                onChange={() => set("refundPartial", partial)}
                className="accent-primary"
              />
              {partial ? t.refundPartial : t.refundFull.replace("{amount}", formatUZS(total, locale))}
            </label>
          ))}
          {form.refundPartial && (
            <div className="grid gap-2">
              <Label htmlFor={`${id}-refund`}>{t.refundAmount}</Label>
              <Input
                id={`${id}-refund`}
                inputMode="numeric"
                value={form.refund}
                aria-invalid={errors.refund ? true : undefined}
                aria-describedby={describedBy("refund") ?? `${id}-refund-hint`}
                onChange={(e) => set("refund", e.target.value)}
              />
              {error("refund") ?? (
                <p id={`${id}-refund-hint`} className="text-xs text-muted-foreground">
                  {t.refundHint}
                </p>
              )}
            </div>
          )}
        </fieldset>
      )}

      {depositDisputed && (
        <fieldset className="grid gap-2" aria-describedby={describedBy("depositDecision")}>
          <legend className="mb-1 text-sm font-medium">{t.depositDecision}</legend>
          <p className="text-xs text-muted-foreground">{t.depositHint.replace("{amount}", formatUZS(deposit, locale))}</p>
          {(["RETURN", "CLAIM"] as const).map((v) => (
            <label key={v} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name={`${id}-deposit`}
                value={v}
                checked={form.depositDecision === v}
                onChange={() => set("depositDecision", v)}
                className="accent-primary"
              />
              {dict.dispute.depositDecisions[v]}
            </label>
          ))}
          {error("depositDecision")}
          {form.depositDecision === "CLAIM" && (
            <div className="grid gap-2">
              <Label htmlFor={`${id}-awarded`}>{t.awarded}</Label>
              <Input
                id={`${id}-awarded`}
                inputMode="numeric"
                value={form.awarded}
                aria-invalid={errors.awarded ? true : undefined}
                aria-describedby={describedBy("awarded")}
                onChange={(e) => set("awarded", e.target.value)}
              />
              {error("awarded")}
            </div>
          )}
        </fieldset>
      )}

      <div className="grid gap-2">
        <Label htmlFor={`${id}-decision`}>{t.decision}</Label>
        <textarea
          id={`${id}-decision`}
          rows={4}
          maxLength={DECISION_LIMITS.max + 100}
          value={form.decision}
          aria-invalid={errors.decision ? true : undefined}
          aria-describedby={describedBy("decision")}
          onChange={(e) => set("decision", e.target.value)}
          className={textareaClass}
        />
        {error("decision")}
      </div>

      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onClose}>
          {dict.admin.cancel}
        </Button>
        <Button type="submit" disabled={resolve.isPending}>
          <GavelIcon />
          {t.resolve}
        </Button>
      </DialogFooter>
    </form>
  );
}
