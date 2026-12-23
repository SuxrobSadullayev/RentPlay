"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ImageOffIcon, XIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { AdminPageHeader, EmptyRow, FilterTabs, LoadError, Pager, useUrlParams } from "@/components/admin/admin-ui";
import { ListingStatusBadge } from "@/components/host/listing-status-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { backendUrl, request } from "@/lib/api/browser";
import { isUuid, LISTING_FILTERS, listQuery, oneOf, pageParam, type AdminListing, type ListingStatus, type Page } from "@/lib/admin";
import { formatDate } from "@/lib/dates";
import { formatUZS } from "@/lib/format";

/**
 * TZ 16.3: e'lonlar. URL'da holat yo'q bo'lsa — moderatsiya navbati (adminning asosiy ishi), `?status=all` — hammasi.
 * `?owner_id=` — bitta egasining e'lonlari (foydalanuvchi profilidan keladi).
 */
export function ListingsList() {
  const { locale, dict } = useI18n();
  const t = dict.admin.listings;
  const url = useUrlParams();
  const rawStatus = url.get("status");
  const status: ListingStatus | "all" = rawStatus === "all" ? "all" : (oneOf(LISTING_FILTERS, rawStatus) ?? "PENDING_MODERATION");
  const ownerRaw = url.get("owner_id");
  const ownerId = isUuid(ownerRaw) ? ownerRaw : undefined;
  const page = pageParam(url.get("page"));
  const query = listQuery({ status: status === "all" ? undefined : status, owner_id: ownerId }, page);

  const listings = useQuery({
    queryKey: ["admin", "listings", query],
    queryFn: () => request<Page<AdminListing>>(backendUrl(`/admin/listings?${query}`)),
    placeholderData: keepPreviousData,
  });

  return (
    <>
      <AdminPageHeader title={t.title} text={t.text} />
      <div className="mb-4 space-y-3">
        <FilterTabs
          label={dict.admin.users.status}
          value={status}
          options={[
            ...LISTING_FILTERS.map((s) => ({ value: s as ListingStatus | "all", label: dict.listingStatuses[s] })),
            { value: "all", label: t.allStatuses },
          ]}
          onChange={(value) => url.set({ status: value === "PENDING_MODERATION" ? undefined : value })}
        />
        {ownerId && (
          <p className="flex items-center gap-2 text-sm">
            <span className="rounded-full bg-accent px-3 py-1 font-medium text-primary">{t.ownerOnly}</span>
            <Button variant="ghost" size="sm" onClick={() => url.set({ owner_id: undefined })}>
              <XIcon />
              {t.clearOwner}
            </Button>
          </p>
        )}
      </div>

      {listings.isError && !listings.data ? (
        <LoadError onRetry={() => void listings.refetch()} />
      ) : !listings.data ? (
        <Skeleton className="h-80 rounded-2xl" />
      ) : listings.data.items.length === 0 ? (
        <EmptyRow />
      ) : (
        <>
          <ul className={listings.isPlaceholderData ? "space-y-2 opacity-60 transition-opacity" : "space-y-2"}>
            {listings.data.items.map((listing) => {
              const image = listing.images[0];
              return (
                <li key={listing.id}>
                  <Link
                    href={localePath(locale, `/admin/listings/${listing.id}`)}
                    className="flex items-center gap-4 rounded-2xl border bg-white p-3 shadow-sm transition hover:border-primary/40 hover:shadow-md"
                  >
                    <span className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-muted">
                      {image ? (
                        <Image src={image.url} alt="" fill unoptimized sizes="4rem" className="object-cover" />
                      ) : (
                        <ImageOffIcon className="absolute inset-0 m-auto size-5 text-muted-foreground" aria-hidden />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{listing.title}</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {dict.consoleModels[listing.console_model]} · {listing.owner.first_name} {listing.owner.last_name_initial}. ·{" "}
                        {locale === "ru" ? listing.city.name_ru : listing.city.name_uz}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        {listing.status === "PENDING_MODERATION" && listing.submitted_at
                          ? t.submitted.replace("{date}", formatDate(listing.submitted_at, locale))
                          : t.created.replace("{date}", formatDate(listing.created_at, locale))}
                      </span>
                    </span>
                    <span className="hidden shrink-0 text-right sm:block">
                      <span className="block font-semibold tabular-nums">{formatUZS(listing.daily_price, locale)}</span>
                      <span className="text-xs text-muted-foreground">{t.columns.price}</span>
                    </span>
                    <ListingStatusBadge status={listing.status} className="shrink-0" />
                  </Link>
                </li>
              );
            })}
          </ul>
          <Pager total={listings.data.total} page={page} onPage={(p) => url.set({ page: String(p) })} />
        </>
      )}
    </>
  );
}
