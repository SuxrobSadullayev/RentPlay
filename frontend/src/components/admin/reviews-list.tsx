"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { EyeIcon, EyeOffIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AdminPageHeader, ConfirmDialog, EmptyRow, FilterTabs, LoadError, Pager, Pill, ReasonDialog, useAdminMutation, useUrlParams } from "@/components/admin/admin-ui";
import { Stars } from "@/components/reviews/stars";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { backendUrl, request } from "@/lib/api/browser";
import { boolParam, isOwnCase, listQuery, pageParam, type AdminReview, type Page } from "@/lib/admin";
import { formatDateTime } from "@/lib/dates";

type Pending = { review: AdminReview; command: "hide" | "unhide" } | null;

/** Sharhlar moderatsiyasi (TZ 14 / 16.3): yashirilgan sharh saytda ko'rinmaydi va reytingga kirmaydi (backend qayta hisoblaydi). */
export function ReviewsList({ actorId }: { actorId: string }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.reviews;
  const url = useUrlParams();
  const hidden = boolParam(url.get("hidden"));
  const page = pageParam(url.get("page"));
  const query = listQuery({ hidden }, page);
  const [pending, setPending] = useState<Pending>(null);
  const close = () => setPending(null);

  const reviews = useQuery({
    queryKey: ["admin", "reviews", query],
    queryFn: () => request<Page<AdminReview>>(backendUrl(`/admin/reviews?${query}`)),
    placeholderData: keepPreviousData,
  });
  const run = useAdminMutation({
    fn: ({ id, command, reason }: { id: string; command: "hide" | "unhide"; reason?: string }) =>
      request<AdminReview>(backendUrl(`/admin/reviews/${id}/${command}`), {
        method: "POST",
        json: reason === undefined ? undefined : { reason },
      }),
    success: ({ command }) => (command === "hide" ? t.hidden : t.unhidden),
    invalidate: [["admin", "reviews"]],
    onSuccess: close,
  });

  return (
    <>
      <AdminPageHeader title={t.title} text={t.text} />
      <div className="mb-4">
        <FilterTabs
          label={t.filter}
          value={hidden ?? "all"}
          options={[
            { value: "all", label: t.all },
            { value: "false", label: t.visible },
            { value: "true", label: t.hiddenOnly },
          ]}
          onChange={(value) => url.set({ hidden: value === "all" ? undefined : value })}
        />
      </div>

      {reviews.isError && !reviews.data ? (
        <LoadError onRetry={() => void reviews.refetch()} />
      ) : !reviews.data ? (
        <Skeleton className="h-80 rounded-2xl" />
      ) : reviews.data.items.length === 0 ? (
        <EmptyRow />
      ) : (
        <>
          <ul className={reviews.isPlaceholderData ? "space-y-3 opacity-60 transition-opacity" : "space-y-3"}>
            {reviews.data.items.map((review) => (
              <li key={review.id} className="rounded-2xl border bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Stars value={review.rating} label={dict.reviews.ratingLabels[review.rating - 1] ?? String(review.rating)} />
                      <span className="text-sm font-semibold">{review.author.first_name}</span>
                      <Pill tone="closed">{t.byRole[review.author_role]}</Pill>
                      {!review.published && <Pill tone="wait">{t.notPublished}</Pill>}
                      {review.hidden_at && <Pill tone="problem">{t.hiddenOnly}</Pill>}
                    </div>
                    <p className="mt-2 text-sm whitespace-pre-line">{review.comment || <span className="text-muted-foreground">{t.noComment}</span>}</p>
                    {review.hidden_reason && (
                      <p className="mt-2 text-xs text-rose-700">{t.hiddenNote.replace("{reason}", review.hidden_reason)}</p>
                    )}
                    <p className="mt-2 text-xs text-muted-foreground">
                      {formatDateTime(review.created_at, locale)} ·{" "}
                      <Link href={localePath(locale, `/admin/listings/${review.listing_id}`)} className="underline hover:text-foreground">
                        {t.listing}
                      </Link>
                    </p>
                  </div>
                  {isOwnCase(actorId, review.author.id, review.subject_id) ? (
                    <span className="text-xs text-muted-foreground">{dict.admin.ownCaseShort}</span>
                  ) : review.hidden_at ? (
                    <Button variant="outline" size="sm" onClick={() => setPending({ review, command: "unhide" })}>
                      <EyeIcon />
                      {t.unhide}
                    </Button>
                  ) : (
                    <Button variant="outline" size="sm" onClick={() => setPending({ review, command: "hide" })}>
                      <EyeOffIcon />
                      {t.hide}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <Pager total={reviews.data.total} page={page} onPage={(p) => url.set({ page: String(p) })} />
        </>
      )}

      <ReasonDialog
        open={pending?.command === "hide"}
        kind="review"
        title={t.hideTitle}
        text={t.hideText}
        label={t.reason}
        confirmLabel={t.hide}
        destructive
        pending={run.isPending}
        onConfirm={(reason) => pending && run.mutate({ id: pending.review.id, command: "hide", reason })}
        onClose={close}
      />
      <ConfirmDialog
        open={pending?.command === "unhide"}
        title={t.unhideTitle}
        text={t.unhideText}
        confirmLabel={t.unhide}
        pending={run.isPending}
        onConfirm={() => pending && run.mutate({ id: pending.review.id, command: "unhide" })}
        onClose={close}
      />
    </>
  );
}
