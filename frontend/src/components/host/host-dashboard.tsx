"use client";

import { useQuery } from "@tanstack/react-query";
import {
  CalendarDaysIcon,
  EyeIcon,
  ImageOffIcon,
  InboxIcon,
  MoreHorizontalIcon,
  PauseIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  SendIcon,
  Trash2Icon,
  WalletIcon,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EmptyState } from "@/components/empty-state";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { localePath } from "@/i18n/paths";
import { backendUrl, request } from "@/lib/api/browser";
import { formatDateTime } from "@/lib/dates";
import { formatUZS } from "@/lib/format";
import { listingActions, type OwnListing } from "@/lib/host-listings";
import { cn } from "@/lib/utils";
import { ListingStatusBadge } from "./listing-status-badge";
import { hostKeys, useListingCommand } from "./queries";

type Page<T> = { items: T[]; total: number };

/** Host paneli (TZ 3.3): kutilayotgan bron so'rovlari va e'lonlar ro'yxati amallari bilan. */
export function HostDashboard() {
  const { locale, dict } = useI18n();
  const t = dict.host;
  const listings = useQuery({
    queryKey: hostKeys.listings,
    queryFn: () => request<Page<OwnListing>>(backendUrl("/host/listings?limit=100")),
  });
  const requests = useQuery({
    queryKey: ["bookings", "HOST", "PENDING_HOST"],
    queryFn: () => request<Page<unknown>>(backendUrl("/bookings?as_party=HOST&status=PENDING_HOST&limit=1")),
  });

  // O'chirilgan (ARCHIVED) e'lonlar panelda ko'rsatilmaydi: ular bilan endi hech narsa qilib bo'lmaydi.
  const items = listings.data?.items.filter((l) => l.status !== "ARCHIVED") ?? [];
  const count = (status: OwnListing["status"]) => items.filter((l) => l.status === status).length;
  const waiting = requests.data?.total ?? 0;

  return (
    <div className="grid gap-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-extrabold">{t.dashboardTitle}</h1>
        <div className="flex flex-wrap gap-2">
          <Link href={localePath(locale, "/host/earnings")} className={buttonVariants({ size: "lg", variant: "outline" })}>
            <WalletIcon />
            {t.earningsCta}
          </Link>
          <Link href={localePath(locale, "/host/listings/new")} className={buttonVariants({ size: "lg" })}>
            <PlusIcon />
            {t.newListing}
          </Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-[2fr_3fr]">
        <section className="flex flex-col justify-between gap-4 rounded-3xl bg-primary p-6 text-primary-foreground shadow-sm">
          <div>
            <p className="flex items-center gap-2 text-sm font-medium">
              <InboxIcon className="size-4" aria-hidden />
              {t.requests}
            </p>
            <p className="mt-2 text-lg font-semibold">
              {requests.isPending ? "…" : waiting > 0 ? formatMessage(t.requestsWaiting, { count: waiting }) : t.noRequests}
            </p>
          </div>
          <Link
            href={localePath(locale, "/bookings?as=host")}
            className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "w-fit")}
          >
            {t.openRequests}
          </Link>
        </section>
        <section className="grid grid-cols-3 gap-3">
          {(["ACTIVE", "PENDING_MODERATION", "DRAFT"] as const).map((s) => (
            <div key={s} className="rounded-3xl border bg-white p-5 shadow-sm">
              <p className="text-3xl font-extrabold">{listings.isPending ? "…" : count(s)}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t.stats[s]}</p>
            </div>
          ))}
        </section>
      </div>

      <section className="grid gap-4">
        <h2 className="text-xl font-bold">{t.myListings}</h2>
        {listings.isPending ? (
          <div className="grid gap-3">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-28 rounded-2xl" />)}
          </div>
        ) : listings.isError ? (
          <EmptyState icon={<InboxIcon />} title={t.loadError} text="" />
        ) : items.length === 0 ? (
          <EmptyState icon={<PlusIcon />} title={t.empty} text={t.emptyHint}>
            <Link href={localePath(locale, "/host/listings/new")} className={cn(buttonVariants({ size: "sm" }), "mt-2")}>
              {t.newListing}
            </Link>
          </EmptyState>
        ) : (
          <ul className="grid gap-3">
            {items.map((l) => (
              <ListingRow key={l.id} listing={l} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ListingRow({ listing: l }: { listing: OwnListing }) {
  const { locale, dict } = useI18n();
  const t = dict.host;
  const router = useRouter();
  const can = listingActions(l.status);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const command = useListingCommand(() => setConfirmArchive(false));
  const editHref = localePath(locale, `/host/listings/${l.id}`);
  const image = l.images[0];
  const showReason = (l.status === "REJECTED" || l.status === "HIDDEN") && l.rejection_reason;

  return (
    <li className="flex items-center gap-4 rounded-2xl border bg-white p-3 shadow-sm">
      <div className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-muted">
        {image ? (
          <Image src={image.url} alt="" fill unoptimized sizes="80px" className="object-cover" />
        ) : (
          <ImageOffIcon className="absolute inset-0 m-auto size-5 text-muted-foreground" aria-hidden />
        )}
      </div>
      <div className="min-w-0 flex-1">
        {can.edit ? (
          <Link href={editHref} className="block truncate font-semibold hover:text-primary">
            {l.title}
          </Link>
        ) : (
          <p className="truncate font-semibold">{l.title}</p>
        )}
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <ListingStatusBadge status={l.status} />
          <span className="text-sm font-semibold">
            {formatUZS(l.daily_price, locale)} <span className="font-normal text-muted-foreground">{dict.listing.perDay}</span>
          </span>
        </div>
        {showReason ? (
          <p className="mt-1.5 line-clamp-2 text-xs text-rose-700">{formatMessage(t.rejectionReason, { reason: l.rejection_reason ?? "" })}</p>
        ) : (
          <p className="mt-1.5 text-xs text-muted-foreground">
            {formatMessage(t.updatedAt, { date: formatDateTime(l.updated_at, locale) })}
          </p>
        )}
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon" aria-label={t.actions.more} disabled={command.isPending} />}
        >
          <MoreHorizontalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {can.edit && (
            <DropdownMenuItem onClick={() => router.push(editHref)}>
              <PencilIcon />
              {t.actions.edit}
            </DropdownMenuItem>
          )}
          {can.edit && (
            <DropdownMenuItem onClick={() => router.push(`${editHref}?step=calendar`)}>
              <CalendarDaysIcon />
              {t.actions.calendar}
            </DropdownMenuItem>
          )}
          {can.view && (
            <DropdownMenuItem onClick={() => router.push(localePath(locale, `/listing/${l.slug}`))}>
              <EyeIcon />
              {t.actions.view}
            </DropdownMenuItem>
          )}
          {can.submit && (
            <DropdownMenuItem onClick={() => router.push(`${editHref}?step=publish`)}>
              <SendIcon />
              {t.actions.submit}
            </DropdownMenuItem>
          )}
          {can.pause && (
            <DropdownMenuItem onClick={() => command.mutate({ id: l.id, command: "pause" })}>
              <PauseIcon />
              {t.actions.pause}
            </DropdownMenuItem>
          )}
          {can.resume && (
            <DropdownMenuItem onClick={() => command.mutate({ id: l.id, command: "resume" })}>
              <PlayIcon />
              {t.actions.resume}
            </DropdownMenuItem>
          )}
          {can.archive && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() => setConfirmArchive(true)}>
                <Trash2Icon />
                {t.actions.archive}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={confirmArchive} onOpenChange={setConfirmArchive}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.archiveTitle}</DialogTitle>
            <DialogDescription>{t.archiveText}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmArchive(false)}>
              {t.cancel}
            </Button>
            <Button
              variant="destructive"
              disabled={command.isPending}
              onClick={() => command.mutate({ id: l.id, command: "archive" })}
            >
              {t.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}
