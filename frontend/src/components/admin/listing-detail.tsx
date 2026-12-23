"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftIcon, CheckIcon, EyeIcon, EyeOffIcon, ExternalLinkIcon, ImageOffIcon, XIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { AdminCard, ConfirmDialog, LoadError, ReasonDialog, useAdminMutation } from "@/components/admin/admin-ui";
import { ListingStatusBadge } from "@/components/host/listing-status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { backendUrl, request } from "@/lib/api/browser";
import { isOwnCase, moderationActions, type AdminListing } from "@/lib/admin";
import { formatDateTime } from "@/lib/dates";
import { formatUZS } from "@/lib/format";
import { cn } from "@/lib/utils";

const listingKey = (id: string) => ["admin", "listing", id] as const;

/** TZ 16.3: e'lonni to'liq ko'rish va moderatsiya (tasdiqlash, sabab bilan rad etish, yashirish, qayta ochish). */
export function ListingDetail({ listingId, actorId }: { listingId: string; actorId: string }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.listings;
  const listing = useQuery({
    queryKey: listingKey(listingId),
    queryFn: () => request<AdminListing>(backendUrl(`/admin/listings/${listingId}`)),
  });

  return (
    <div className="space-y-6">
      <Link href={localePath(locale, "/admin/listings")} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" aria-hidden />
        {t.back}
      </Link>
      {listing.isError ? (
        <LoadError onRetry={() => void listing.refetch()} />
      ) : !listing.data ? (
        <Skeleton className="h-96 rounded-3xl" />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 space-y-6">
            <Header listing={listing.data} />
            <Gallery listing={listing.data} />
            <Details listing={listing.data} />
          </div>
          <div className="space-y-6 xl:sticky xl:top-24 xl:self-start">
            <Moderation listing={listing.data} actorId={actorId} />
            <Owner listing={listing.data} />
          </div>
        </div>
      )}
    </div>
  );
}

function Header({ listing }: { listing: AdminListing }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.listings;
  return (
    <AdminCard>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold break-words">{listing.title}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {listing.submitted_at && listing.status === "PENDING_MODERATION"
              ? t.submitted.replace("{date}", formatDateTime(listing.submitted_at, locale))
              : t.created.replace("{date}", formatDateTime(listing.created_at, locale))}
          </p>
        </div>
        <ListingStatusBadge status={listing.status} />
      </div>
      {listing.rejection_reason && (listing.status === "REJECTED" || listing.status === "HIDDEN") && (
        <p className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">
          <span className="font-semibold">{t.rejectionReason}:</span> {listing.rejection_reason}
        </p>
      )}
      {listing.status === "ACTIVE" && (
        <Link
          href={localePath(locale, `/listing/${listing.slug}`)}
          target="_blank"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-4")}
        >
          <ExternalLinkIcon />
          {t.viewOnSite}
        </Link>
      )}
    </AdminCard>
  );
}

function Gallery({ listing }: { listing: AdminListing }) {
  const { dict } = useI18n();
  if (listing.images.length === 0) {
    return (
      <AdminCard>
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <ImageOffIcon className="size-4" aria-hidden />
          {dict.admin.listings.noImages}
        </p>
      </AdminCard>
    );
  }
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {listing.images.map((image, i) => (
        <li key={image.id} className={cn("relative aspect-[4/3] overflow-hidden rounded-2xl bg-muted", i === 0 && "col-span-2 row-span-2")}>
          {/* Moderator rasmni asl o'lchamda ko'ra olsin — yangi oynada ochiladi. */}
          <a href={image.url} target="_blank" rel="noreferrer" className="block size-full">
            <Image src={image.url} alt={`${listing.title} — ${i + 1}`} fill unoptimized sizes="(min-width: 640px) 33vw, 50vw" className="object-cover" />
          </a>
        </li>
      ))}
    </ul>
  );
}

function Details({ listing }: { listing: AdminListing }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.listings;
  const place = [locale === "ru" ? listing.city.name_ru : listing.city.name_uz, listing.district && (locale === "ru" ? listing.district.name_ru : listing.district.name_uz)]
    .filter(Boolean)
    .join(", ");
  const days = listing.max_rental_days
    ? t.daysRange.replace("{min}", String(listing.min_rental_days)).replace("{max}", String(listing.max_rental_days))
    : t.daysFrom.replace("{min}", String(listing.min_rental_days));
  const rows: [string, ReactNode][] = [
    [t.fields.model, dict.consoleModels[listing.console_model]],
    [t.fields.condition, dict.conditions[listing.condition]],
    [t.fields.year, listing.manufacture_year ?? t.none],
    [t.fields.controllers, listing.controllers_count],
    [t.fields.price, formatUZS(listing.daily_price, locale)],
    [t.fields.deposit, formatUZS(listing.deposit_amount, locale)],
    [t.fields.delivery, listing.delivery_available ? formatUZS(listing.delivery_price ?? 0, locale) : t.deliveryNo],
    [t.fields.rentalDays, days],
    [t.fields.city, place],
    [t.fields.rating, listing.rating_avg !== null ? `${listing.rating_avg.toFixed(1)} (${listing.rating_count})` : t.none],
  ];
  const cables = [
    listing.has_hdmi_cable && t.cables.hdmi,
    listing.has_power_cable && t.cables.power,
    listing.has_charging_cable && t.cables.charging,
  ].filter((x): x is string => Boolean(x));

  return (
    <AdminCard title={t.details}>
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 font-medium">{value}</dd>
          </div>
        ))}
        {listing.pickup_address && (
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">{t.pickupAddress}</dt>
            <dd className="mt-0.5 font-medium">{listing.pickup_address}</dd>
          </div>
        )}
      </dl>
      <h3 className="mt-6 mb-2 font-semibold">{t.description}</h3>
      <p className="text-sm whitespace-pre-line text-muted-foreground">{listing.description}</p>
      <h3 className="mt-6 mb-2 font-semibold">{t.kit}</h3>
      <Tags items={cables} empty={t.none} />
      <h3 className="mt-4 mb-2 font-semibold">{t.games}</h3>
      <Tags items={listing.games} empty={t.none} />
      <h3 className="mt-4 mb-2 font-semibold">{t.accessories}</h3>
      <Tags items={listing.accessories} empty={t.none} />
    </AdminCard>
  );
}

function Tags({ items, empty }: { items: string[]; empty: string }) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li key={item} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium">
          {item}
        </li>
      ))}
    </ul>
  );
}

function Owner({ listing }: { listing: AdminListing }) {
  const { locale, dict } = useI18n();
  const t = dict.admin.listings;
  return (
    <AdminCard title={t.owner}>
      <p className="font-semibold">
        {listing.owner.first_name} {listing.owner.last_name_initial}
      </p>
      <div className="mt-3 flex flex-col gap-2">
        <Link href={localePath(locale, `/admin/users/${listing.owner_id}`)} className={buttonVariants({ variant: "outline", size: "sm" })}>
          {t.ownerProfile}
        </Link>
        <Link href={localePath(locale, `/admin/listings?status=all&owner_id=${listing.owner_id}`)} className={buttonVariants({ variant: "ghost", size: "sm" })}>
          {dict.admin.reports.listingsLink}
        </Link>
        <Link href={localePath(locale, `/admin/bookings?listing_id=${listing.id}`)} className={buttonVariants({ variant: "ghost", size: "sm" })}>
          {dict.admin.bookings.listingBookings}
        </Link>
      </div>
    </AdminCard>
  );
}

type Command = "approve" | "reject" | "hide" | "unhide";

function Moderation({ listing, actorId }: { listing: AdminListing; actorId: string }) {
  const { dict } = useI18n();
  const t = dict.admin.listings;
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<Command | null>(null);
  const close = () => setDialog(null);
  const actions = moderationActions(listing.status);
  const done: Record<Command, string> = { approve: t.approved, reject: t.rejected, hide: t.hidden, unhide: t.unhidden };
  const run = useAdminMutation({
    fn: ({ command, reason }: { command: Command; reason?: string }) =>
      request<AdminListing>(backendUrl(`/admin/listings/${listing.id}/${command}`), {
        method: "POST",
        json: reason === undefined ? undefined : { reason },
      }),
    success: ({ command }) => done[command],
    invalidate: [["admin", "listings"]],
    onSuccess: (updated) => {
      queryClient.setQueryData(listingKey(listing.id), updated);
      close();
    },
  });
  const none = !actions.approve && !actions.reject && !actions.hide && !actions.unhide;

  return (
    <AdminCard title={t.actionsTitle}>
      {isOwnCase(actorId, listing.owner_id) ? (
        <p className="text-sm text-muted-foreground">{dict.admin.ownCase}</p>
      ) : none ? (
        <p className="text-sm text-muted-foreground">{t.noActions}</p>
      ) : (
        <div className="flex flex-col gap-2">
          {actions.approve && (
            <Button onClick={() => setDialog("approve")}>
              <CheckIcon />
              {t.approve}
            </Button>
          )}
          {actions.reject && (
            <Button variant="outline" onClick={() => setDialog("reject")}>
              <XIcon />
              {t.reject}
            </Button>
          )}
          {actions.hide && (
            <Button variant="destructive" onClick={() => setDialog("hide")}>
              <EyeOffIcon />
              {t.hide}
            </Button>
          )}
          {actions.unhide && (
            <Button variant="outline" onClick={() => setDialog("unhide")}>
              <EyeIcon />
              {t.unhide}
            </Button>
          )}
        </div>
      )}
      <ConfirmDialog
        open={dialog === "approve"}
        title={t.approveTitle}
        text={t.approveText}
        confirmLabel={t.approve}
        pending={run.isPending}
        onConfirm={() => run.mutate({ command: "approve" })}
        onClose={close}
      />
      <ReasonDialog
        open={dialog === "reject"}
        kind="listing"
        title={t.rejectTitle}
        text={t.rejectText}
        label={t.reason}
        confirmLabel={t.reject}
        destructive
        pending={run.isPending}
        onConfirm={(reason) => run.mutate({ command: "reject", reason })}
        onClose={close}
      />
      <ReasonDialog
        open={dialog === "hide"}
        kind="listing"
        title={t.hideTitle}
        text={t.hideText}
        label={t.reason}
        confirmLabel={t.hide}
        destructive
        pending={run.isPending}
        onConfirm={(reason) => run.mutate({ command: "hide", reason })}
        onClose={close}
      />
      <ConfirmDialog
        open={dialog === "unhide"}
        title={t.unhideTitle}
        text={t.unhideText}
        confirmLabel={t.unhide}
        pending={run.isPending}
        onConfirm={() => run.mutate({ command: "unhide" })}
        onClose={close}
      />
    </AdminCard>
  );
}
