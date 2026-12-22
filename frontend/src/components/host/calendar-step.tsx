"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LockIcon, UnlockIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Field } from "@/components/auth/field";
import { AvailabilityCalendar } from "@/components/listing/availability-calendar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";
import { addDays, formatDay, todayInTashkent } from "@/lib/dates";
import { LIMITS, type Block } from "@/lib/host-listings";
import { hostKeys } from "./queries";

/** Bitta blok ko'pi bilan 180 kun, 365 kundan uzoq bo'lmagan kelajakda (availability/schemas.py, service.py). */
const MAX_BLOCK_DAYS = 180;
const MAX_AHEAD_DAYS = 365;

/**
 * 6-qadam: kalendar (TZ 8.6). Host kunlarni yopadi (ta'til, shaxsiy foydalanish) yoki qayta ochadi.
 * Bron egallagan kunlar ham ro'yxatda, lekin ularni bu yerda ochib bo'lmaydi — bron orqali bekor qilinadi.
 */
export function CalendarStep({ listingId }: { listingId: string }) {
  const { locale, dict } = useI18n();
  const t = dict.hostListing.calendar;
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const today = todayInTashkent();
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [note, setNote] = useState("");
  const [rangeError, setRangeError] = useState(false);

  const blocks = useQuery({
    queryKey: hostKeys.blocks(listingId),
    queryFn: () => request<Block[]>(backendUrl(`/host/listings/${listingId}/availability`)),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: hostKeys.blocks(listingId) });

  const add = useMutation({
    mutationFn: (range: { start: string; end: string }) =>
      request<Block>(backendUrl(`/host/listings/${listingId}/availability`), {
        method: "POST",
        json: { start_date: range.start, end_date: range.end, note: note.trim() || null },
      }),
    onSuccess: () => {
      toast.success(t.added);
      setStart("");
      setEnd("");
      setNote("");
      void refresh();
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const remove = useMutation({
    mutationFn: (blockId: string) =>
      request<undefined>(backendUrl(`/host/listings/${listingId}/availability/${blockId}`), { method: "DELETE" }),
    onSuccess: () => {
      toast.success(t.removed);
      void refresh();
    },
    onError: (error) => {
      toast.error(errorMessage(error));
      void refresh();
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    // Bitta kun yopilsa — tugash sanasi boshlanish bilan bir xil.
    const last = end || start;
    const ok = Boolean(start) && last >= start && last <= addDays(start, MAX_BLOCK_DAYS - 1);
    setRangeError(!ok);
    if (ok) add.mutate({ start, end: last });
  };

  return (
    <div className="grid gap-6">
      <p className="text-sm text-muted-foreground">{t.hint}</p>

      {blocks.isPending ? (
        <Skeleton className="h-72 rounded-2xl" />
      ) : (
        <AvailabilityCalendar busy={blocks.data ?? []} today={today} />
      )}

      <form onSubmit={submit} className="grid gap-4 rounded-2xl border bg-muted/30 p-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="b-start" label={t.start}>
            <Input
              id="b-start"
              type="date"
              min={today}
              max={addDays(today, MAX_AHEAD_DAYS)}
              value={start}
              onChange={(e) => {
                setStart(e.target.value);
                if (end && e.target.value > end) setEnd("");
              }}
            />
          </Field>
          <Field id="b-end" label={t.end}>
            <Input
              id="b-end"
              type="date"
              min={start || today}
              max={start ? addDays(start, MAX_BLOCK_DAYS - 1) : addDays(today, MAX_AHEAD_DAYS)}
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </Field>
        </div>
        <Field id="b-note" label={t.note}>
          <Input id="b-note" value={note} maxLength={LIMITS.noteMax} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {rangeError && (
          <p role="alert" className="text-xs text-destructive">
            {t.invalidRange}
          </p>
        )}
        <Button type="submit" variant="secondary" className="w-fit" disabled={add.isPending}>
          <LockIcon />
          {t.add}
        </Button>
      </form>

      <section className="grid gap-3">
        <h3 className="font-semibold">{t.blocks}</h3>
        {blocks.data?.length ? (
          <ul className="grid gap-2">
            {blocks.data.map((b) => (
              <li key={b.id} className="flex items-center gap-3 rounded-xl border bg-white px-4 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {formatDay(b.start_date, locale)}
                    {b.end_date !== b.start_date && ` — ${formatDay(b.end_date, locale)}`}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {b.kind === "BOOKING" ? t.booking : t.hostBlock}
                    {b.note && ` · ${b.note}`}
                  </p>
                </div>
                {b.kind === "HOST_BLOCK" && (
                  <Button type="button" variant="ghost" size="sm" disabled={remove.isPending} onClick={() => remove.mutate(b.id)}>
                    <UnlockIcon />
                    {t.reopen}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          !blocks.isPending && <p className="text-sm text-muted-foreground">{t.none}</p>
        )}
      </section>
    </div>
  );
}
