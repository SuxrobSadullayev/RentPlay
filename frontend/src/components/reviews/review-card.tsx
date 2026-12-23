"use client";

import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { formatDate } from "@/lib/dates";
import type { Review } from "@/lib/reviews";
import { Stars } from "./stars";

/** Bitta sharh: kim, qachon, baho va izoh. E'lon sahifasi, bron sahifasi va profil reytingi shuni ishlatadi. */
export function ReviewCard({ review: r }: { review: Review }) {
  const { locale, dict } = useI18n();
  return (
    <article className="grid gap-1.5">
      <div className="flex items-center gap-3">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-bold text-primary">
          {r.author.first_name.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{r.author.first_name}</p>
          <p className="text-xs text-muted-foreground">
            <time dateTime={r.created_at}>{formatDate(r.created_at, locale)}</time>
          </p>
        </div>
        <Stars value={r.rating} label={formatMessage(dict.reviews.starsLabel, { value: r.rating })} className="ml-auto" />
      </div>
      {r.comment && <p className="text-sm whitespace-pre-line text-foreground/90">{r.comment}</p>}
    </article>
  );
}
