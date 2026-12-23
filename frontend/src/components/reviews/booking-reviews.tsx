"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LockIcon, StarIcon } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { textareaClass } from "@/components/host/form-steps";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";
import { formatDateTime } from "@/lib/dates";
import {
  REVIEW_LIMITS,
  reviewKeys,
  reviewPayload,
  reviewProblem,
  reviewStage,
  type BookingReviews as BookingReviewsData,
  type Review,
} from "@/lib/reviews";
import { ReviewCard } from "./review-card";
import { StarInput } from "./stars";

/**
 * Bron sahifasidagi sharh bloki (faqat COMPLETED bron uchun ko'rsatiladi).
 * Ijarachi konsol va uning egasini, ega esa ijarachini baholaydi (TZ 14: "Host haqida", "Renter haqida").
 */
export function BookingReviews({ bookingId, viewer }: { bookingId: string; viewer: "RENTER" | "HOST" }) {
  const { locale, dict } = useI18n();
  const t = dict.reviews;
  const errorMessage = useErrorMessage();
  const query = useQuery({
    queryKey: reviewKeys.booking(bookingId),
    queryFn: () => request<BookingReviewsData>(backendUrl(`/bookings/${bookingId}/reviews`)),
  });

  if (query.isPending) return <Skeleton className="h-40 rounded-3xl" />;
  if (query.isError) return <p role="alert" className="rounded-2xl bg-rose-50 p-4 text-sm text-rose-700">{errorMessage(query.error)}</p>;

  const data = query.data;
  const stage = reviewStage(data);
  if (stage === "none") return null;
  const deadline = data.review_deadline ? formatDateTime(data.review_deadline, locale) : "";
  const theirsTitle = viewer === "RENTER" ? t.theirsHost : t.theirsRenter;

  return (
    <section className="rounded-3xl border bg-white p-5 shadow-sm">
      <h2 className="mb-1 flex items-center gap-2 font-bold">
        <StarIcon className="size-5 fill-amber-400 text-amber-400" aria-hidden />
        {stage === "write" ? (viewer === "RENTER" ? t.writeTitleRenter : t.writeTitleHost) : t.title}
      </h2>

      {stage === "write" && (
        <>
          <p className="mb-4 text-sm text-muted-foreground">{viewer === "RENTER" ? t.writeTextRenter : t.writeTextHost}</p>
          <ReviewForm bookingId={bookingId} />
          <p className="mt-4 flex items-start gap-2 rounded-2xl bg-muted px-4 py-3 text-xs text-muted-foreground">
            <LockIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              {t.blind} {formatMessage(t.deadline, { date: deadline })}
            </span>
          </p>
        </>
      )}

      {stage !== "write" && (
        <div className="mt-4 grid gap-5 md:grid-cols-2">
          <Block title={t.yours}>
            {data.mine ? (
              <>
                <ReviewCard review={data.mine} />
                {!data.mine.published && (
                  <p className="mt-3 flex items-start gap-2 text-xs text-muted-foreground">
                    <LockIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    {formatMessage(t.hiddenUntil, { date: deadline })}
                  </p>
                )}
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{t.missed}</p>
            )}
          </Block>
          <Block title={theirsTitle}>
            <TheirReview theirs={data.theirs} mine={data.mine} />
          </Block>
        </div>
      )}
    </section>
  );
}

function TheirReview({ theirs, mine }: { theirs: Review | null; mine: Review | null }) {
  const { dict } = useI18n();
  if (theirs) return <ReviewCard review={theirs} />;
  // Mening sharhim ochilgan, lekin boshqa tomonniki yo'q — demak u muddat ichida yozmagan.
  if (mine?.published) return <p className="text-sm text-muted-foreground">{dict.reviews.theyDidNotWrite}</p>;
  return <p className="text-sm text-muted-foreground">{dict.reviews.theirsHidden}</p>;
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border p-4">
      <h3 className="mb-3 text-sm font-semibold text-muted-foreground">{title}</h3>
      {children}
    </div>
  );
}

function ReviewForm({ bookingId }: { bookingId: string }) {
  const { dict } = useI18n();
  const t = dict.reviews;
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const commentId = useId();
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = useMutation({
    mutationFn: () => request<Review>(backendUrl("/reviews"), { method: "POST", json: reviewPayload(bookingId, rating ?? 0, comment) }),
    onSuccess: () => {
      toast.success(t.sent);
      void queryClient.invalidateQueries({ queryKey: reviewKeys.booking(bookingId) });
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const onSubmit = () => {
    const problem = reviewProblem(rating, comment);
    if (problem) {
      setError(problem === "rating" ? t.ratingRequired : problem === "commentShort" ? t.commentShort : t.commentLong);
      return;
    }
    setError(null);
    submit.mutate();
  };

  return (
    <div className="grid gap-4">
      <StarInput
        value={rating}
        onChange={(v) => {
          setRating(v);
          setError(null);
        }}
        legend={t.ratingLegend}
        labels={t.ratingLabels}
        invalid={error === t.ratingRequired}
      />
      <div className="grid gap-2">
        <Label htmlFor={commentId}>{t.comment}</Label>
        <textarea
          id={commentId}
          rows={3}
          value={comment}
          maxLength={REVIEW_LIMITS.commentMax + 100}
          placeholder={t.commentPlaceholder}
          onChange={(e) => setComment(e.target.value)}
          className={textareaClass}
        />
        <p className="text-right text-xs text-muted-foreground">
          {comment.trim().length} / {REVIEW_LIMITS.commentMax}
        </p>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button size="lg" className="w-fit" disabled={submit.isPending} onClick={onSubmit}>
        {t.submit}
      </Button>
    </div>
  );
}
