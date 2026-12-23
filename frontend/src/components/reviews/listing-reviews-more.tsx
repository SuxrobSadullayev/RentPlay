"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/dictionary-provider";
import { backendUrl, request } from "@/lib/api/browser";
import { REVIEW_LIMITS, reviewKeys, type ReviewsPage } from "@/lib/reviews";
import { ReviewCard } from "./review-card";

/**
 * E'lon sahifasidagi sharhlarning davomi. Birinchi sahifa serverda (keshdan) chiqadi — tez va qidiruv
 * tizimlariga ko'rinadi; qolganlari "Yana ko'rsatish" bosilganda brauzerda yuklanadi.
 */
export function ListingReviewsMore({ listingId, shown, total }: { listingId: string; shown: number; total: number }) {
  const { dict } = useI18n();
  const query = useInfiniteQuery({
    queryKey: [...reviewKeys.listing(listingId), shown],
    queryFn: ({ pageParam }) =>
      request<ReviewsPage>(backendUrl(`/listings/${listingId}/reviews?limit=${REVIEW_LIMITS.pageSize}&offset=${pageParam}`)),
    initialPageParam: shown,
    getNextPageParam: (last) => {
      const next = last.offset + last.items.length;
      return next < last.total ? next : undefined;
    },
    enabled: false, // faqat tugma bosilganda
  });

  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const hasMore = query.data ? query.hasNextPage : shown < total;

  return (
    <>
      {items.map((r) => (
        <li key={r.id} className="border-b pb-5 last:border-0 last:pb-0">
          <ReviewCard review={r} />
        </li>
      ))}
      {hasMore && (
        <li>
          <Button
            variant="secondary"
            disabled={query.isFetching}
            onClick={() => void (query.data ? query.fetchNextPage() : query.refetch())}
          >
            {dict.reviews.loadMore}
          </Button>
        </li>
      )}
    </>
  );
}
