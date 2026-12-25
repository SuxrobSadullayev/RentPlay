"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ImageIcon, ScaleIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Field, fieldAria } from "@/components/auth/field";
import { selectClass, textareaClass } from "@/components/host/form-steps";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";
import type { Booking, Viewer } from "@/lib/bookings";
import { formatDateTime } from "@/lib/dates";
import { formatUZS, sumToTiyin } from "@/lib/format";
import { claimAllowed, disputeTextProblem, HANDOVER_LIMITS, onlyNoShow, type Dispute, type DisputeCategory, type DisputeOpenIn } from "@/lib/handover";
import { imageProblem } from "@/lib/host-listings";
import { useBookingError } from "./use-booking-error";

export const disputeKey = (bookingId: string) => ["booking", bookingId, "dispute"] as const;

/**
 * Nizo ochish (TZ 11.4): turi faqat shu holatda ruxsat etilganlardan (`disputeCategories`). To'langan bronda host uchun
 * yagona tur bor — "ijarachi kelmadi": u oddiy so'z bilan aytiladi, tur tanlash va summa so'ralmaydi.
 */
export function DisputeOpenDialog({
  booking,
  viewer,
  categories,
  open,
  onOpenChange,
  onDone,
}: {
  booking: Booking;
  viewer: Viewer;
  categories: DisputeCategory[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const { dict } = useI18n();
  const t = dict.dispute;
  const noShow = onlyNoShow(categories);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{noShow ? t.noShow.title : t.openTitle}</DialogTitle>
          <DialogDescription>{noShow ? t.noShow.intro : t.openIntro}</DialogDescription>
        </DialogHeader>
        {open && categories.length > 0 && (
          <OpenForm booking={booking} viewer={viewer} categories={categories} onCancel={() => onOpenChange(false)} onDone={onDone} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function OpenForm({
  booking,
  viewer,
  categories,
  onCancel,
  onDone,
}: {
  booking: Booking;
  viewer: Viewer;
  categories: DisputeCategory[];
  onCancel: () => void;
  onDone: () => void;
}) {
  const { dict } = useI18n();
  const t = dict.dispute;
  const [category, setCategory] = useState<DisputeCategory>(categories[0]);
  const [description, setDescription] = useState("");
  const [claimed, setClaimed] = useState("");
  const [errors, setErrors] = useState<{ description?: string; claimed?: string }>({});
  const noShow = category === "RENTER_NO_SHOW";
  const choose = !onlyNoShow(categories);
  const withClaim = claimAllowed(viewer, category);

  const open = useMutation({
    mutationFn: (json: DisputeOpenIn) => request<Dispute>(backendUrl(`/bookings/${booking.id}/disputes`), { method: "POST", json }),
    onSuccess: onDone,
    onError: useBookingError(booking.id),
  });

  return (
    <form
      noValidate
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const found: typeof errors = {};
        const problem = disputeTextProblem(description);
        if (problem) found.description = problem === "short" ? t.descriptionShort : t.descriptionLong;
        const raw = withClaim ? claimed.trim() : "";
        // So'mda kiritiladi, tiyinda yuboriladi.
        const sum = raw === "" ? null : /^\d{1,12}$/.test(raw) ? Number(raw) : NaN;
        if (sum !== null && (Number.isNaN(sum) || sum <= 0)) found.claimed = t.claimedInvalid;
        setErrors(found);
        if (Object.keys(found).length > 0) return;
        open.mutate({ category, description: description.trim(), ...(sum && { claimed_amount: sumToTiyin(sum) }) });
      }}
    >
      {choose && (
        <Field id="dp-category" label={t.category}>
          <select id="dp-category" value={category} onChange={(e) => setCategory(e.target.value as DisputeCategory)} className={selectClass}>
            {categories.map((c) => (
              <option key={c} value={c}>{t.categories[c]}</option>
            ))}
          </select>
        </Field>
      )}
      <Field id="dp-description" label={t.description} error={errors.description} hint={noShow ? t.noShow.evidenceHint : undefined}>
        <textarea
          {...fieldAria("dp-description", errors.description, noShow ? t.noShow.evidenceHint : undefined)}
          rows={4}
          maxLength={HANDOVER_LIMITS.disputeMax}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={noShow ? t.noShow.placeholder : t.descriptionPlaceholder}
          className={textareaClass}
        />
      </Field>
      {withClaim && (
        <Field id="dp-claimed" label={t.claimed} error={errors.claimed} hint={t.claimedHint}>
          <Input {...fieldAria("dp-claimed", errors.claimed, t.claimedHint)} inputMode="numeric" value={claimed} onChange={(e) => setClaimed(e.target.value)} className="h-11" />
        </Field>
      )}
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onCancel}>{dict.bookings.back}</Button>
        <Button type="submit" variant="destructive" disabled={open.isPending}>{choose ? t.submit : t.noShow.submit}</Button>
      </DialogFooter>
    </form>
  );
}

/** Nizo kartochkasi: holat, tavsif, admin qarori va dalillar (ikkala tomon qo'sha oladi, hal bo'lguncha). */
export function DisputeCard({ bookingId, viewer }: { bookingId: string; viewer: Viewer }) {
  const { locale, dict } = useI18n();
  const t = dict.dispute;
  const errorMessage = useErrorMessage();
  const query = useQuery({
    queryKey: disputeKey(bookingId),
    queryFn: () => request<Dispute>(backendUrl(`/bookings/${bookingId}/dispute`)),
  });

  if (query.isPending) return <Skeleton className="h-40 rounded-3xl" />;
  if (query.isError) {
    return <p role="alert" className="rounded-2xl bg-rose-50 p-4 text-sm text-rose-700">{errorMessage(query.error)}</p>;
  }
  const d = query.data;
  const resolved = d.status === "RESOLVED";

  return (
    <section className="grid gap-4 rounded-3xl border border-rose-200 bg-white p-5 shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-2 font-bold">
          <ScaleIcon className="size-5 text-rose-600" aria-hidden />
          {t.title}: {t.categories[d.category]}
        </h2>
        <span className={resolved ? "rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700" : "rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700"}>
          {t.statuses[d.status]}
        </span>
      </header>
      <p className="text-xs text-muted-foreground">
        {formatMessage(t.openedBy, { party: d.opened_by === viewer ? t.you : dict.bookings.actors[d.opened_by], date: formatDateTime(d.created_at, locale) })}
      </p>
      <p className="text-sm whitespace-pre-line">{d.description}</p>
      {d.claimed_amount != null && <p className="text-sm font-medium">{formatMessage(t.claimedAmount, { amount: formatUZS(d.claimed_amount, locale) })}</p>}

      {resolved && (
        <div className="grid gap-1.5 rounded-2xl bg-emerald-50 p-4 text-sm">
          <p className="font-semibold">
            {t.decision}
            {d.resolution ? ` — ${t.resolutions[d.resolution]}` : ""}
          </p>
          {d.decision && <p className="whitespace-pre-line">{d.decision}</p>}
          {d.deposit_decision && <p>{t.depositDecisions[d.deposit_decision]}</p>}
          {d.awarded_amount != null && <p>{formatMessage(t.awarded, { amount: formatUZS(d.awarded_amount, locale) })}</p>}
        </div>
      )}

      <div>
        <h3 className="mb-2 text-sm font-semibold">{t.evidence}</h3>
        {d.evidence.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t.noEvidence}</p>
        ) : (
          <ul className="grid gap-2">
            {d.evidence.map((e) => (
              <li key={e.id} className="flex gap-3 rounded-xl bg-muted/60 p-3 text-sm">
                {e.image && (
                  <a href={e.image.url} target="_blank" rel="noopener noreferrer" aria-label={t.evidencePhoto} className="size-16 shrink-0 overflow-hidden rounded-lg bg-muted">
                    {/* eslint-disable-next-line @next/next/no-img-element -- imzolangan, muddatli havola */}
                    <img src={e.image.url} alt="" loading="lazy" className="size-full object-cover" />
                  </a>
                )}
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">
                    {e.party === viewer ? t.you : dict.bookings.actors[e.party]} · {formatDateTime(e.created_at, locale)}
                  </p>
                  {e.note && <p className="whitespace-pre-line">{e.note}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {resolved ? <p className="text-xs text-muted-foreground">{t.closed}</p> : <EvidenceForm dispute={d} bookingId={bookingId} />}
    </section>
  );
}

function EvidenceForm({ dispute, bookingId }: { dispute: Dispute; bookingId: string }) {
  const { dict } = useI18n();
  const t = dict.dispute;
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  const [image, setImage] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0); // fayl maydonini tozalash uchun qayta yaratamiz
  const [error, setError] = useState<string | null>(null);

  const send = useMutation({
    mutationFn: (data: FormData) => request<Dispute>(backendUrl(`/disputes/${dispute.id}/evidence`), { method: "POST", formData: data }),
    onSuccess: (updated) => {
      queryClient.setQueryData(disputeKey(bookingId), updated);
      setNote("");
      setImage(null);
      setFileKey((k) => k + 1);
      toast.success(dict.bookings.done);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  return (
    <form
      noValidate
      className="grid gap-3 border-t pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        const text = note.trim();
        if (!text && !image) return setError(t.evidenceEmpty);
        const bad = image ? imageProblem(image) : null;
        if (bad) return setError(dict.handover.errors[bad === "type" ? "photoType" : "photoSize"]);
        setError(null);
        const data = new FormData();
        if (text) data.append("note", text);
        if (image) data.append("image", image);
        send.mutate(data);
      }}
    >
      <Field id="ev-note" label={t.evidenceNote} error={error ?? undefined}>
        <textarea
          {...fieldAria("ev-note", error ?? undefined)}
          rows={2}
          maxLength={HANDOVER_LIMITS.evidenceMax}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className={textareaClass.replace("min-h-32", "min-h-20")}
        />
      </Field>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-muted-foreground hover:text-primary">
          <ImageIcon className="size-4" aria-hidden />
          <span>{image ? image.name : t.evidenceImage}</span>
          <input
            key={fileKey}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => setImage(e.target.files?.[0] ?? null)}
          />
        </label>
        <Button type="submit" size="sm" disabled={send.isPending}>{t.evidenceSend}</Button>
      </div>
    </form>
  );
}
