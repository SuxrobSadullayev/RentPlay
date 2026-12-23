"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { ChevronDownIcon, ChevronUpIcon, StarIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { backendUrl, request } from "@/lib/api/browser";
import { REVIEW_LIMITS, formatRating, reviewKeys, type Party, type ReviewsPage } from "@/lib/reviews";
import { ReviewCard } from "./review-card";

/**
 * Foydalanuvchining reytingi bir rolda: `HOST` — ijaraga beruvchi sifatida olgan sharhlari,
 * `RENTER` — ijarachi sifatida. Host bron so'rovini tasdiqlashdan oldin ijarachining reytingini,
 * ijarachi esa egasining reytingini ko'radi (TZ 6.3, 14). Ma'lumot ochiq — BFF orqali tokensiz ham ishlaydi.
 */
export function UserRating({ userId, role }: { userId: string; role: Exclude<Party, "SYSTEM"> }) {
  const { dict } = useI18n();
  const t = dict.reviews;
  const [open, setOpen] = useState(false);
  const query = useInfiniteQuery({
    queryKey: reviewKeys.user(userId, role),
    queryFn: ({ pageParam }) =>
      request<ReviewsPage>(backendUrl(`/users/${userId}/reviews?role=${role}&limit=${REVIEW_LIMITS.pageSize}&offset=${pageParam}`)),
    initialPageParam: 0,
    getNextPageParam: (last) => {
      const next = last.offset + last.items.length;
      return next < last.total ? next : undefined;
    },
    retry: false,
  });

  if (query.isPending || query.isError) return null;
  const summary = query.data.pages[0]?.summary;
  const average = formatRating(summary?.average);
  const items = query.data.pages.flatMap((p) => p.items);
  const roleLabel = role === "HOST" ? t.asHost : t.asRenter;

  if (!average || !summary || summary.count === 0) {
    return <p className="text-sm text-muted-foreground">{formatMessage(t.noRatingYet, { role: roleLabel })}</p>;
  }

  return (
    <div className="grid gap-3">
      <p className="flex flex-wrap items-center gap-1.5 text-sm">
        <StarIcon className="size-4 fill-amber-400 text-amber-400" aria-hidden />
        <span className="font-semibold">{average}</span>
        <span className="text-muted-foreground">· {formatMessage(t.count, { count: summary.count })} · {roleLabel}</span>
      </p>
      {items.length > 0 && (
        <Button variant="ghost" size="sm" className="w-fit px-2" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? <ChevronUpIcon /> : <ChevronDownIcon />}
          {open ? t.hideReviews : t.showReviews}
        </Button>
      )}
      {open && (
        <ul className="grid gap-4">
          {items.map((r) => (
            <li key={r.id} className="border-b pb-4 last:border-0 last:pb-0">
              <ReviewCard review={r} />
            </li>
          ))}
          {query.hasNextPage && (
            <li>
              <Button variant="secondary" size="sm" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
                {t.loadMore}
              </Button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
