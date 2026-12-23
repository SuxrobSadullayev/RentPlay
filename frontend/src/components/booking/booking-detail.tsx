"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangleIcon, ArrowLeftIcon, CheckIcon, ClockIcon, CreditCardIcon, InfoIcon, MapPinIcon, MessageCircleIcon, PackageCheckIcon, PhoneIcon, UndoIcon, XIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { CheckRow } from "@/components/host/form-steps";
import { BookingReviews } from "@/components/reviews/booking-reviews";
import { UserRating } from "@/components/reviews/user-rating";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { localePath } from "@/i18n/paths";
import { useErrorMessage } from "@/i18n/use-error-message";
import { backendUrl, request } from "@/lib/api/browser";
import { bookingActions, isPaymeCheckoutUrl, viewerOf, type Booking } from "@/lib/bookings";
import { chatKeys, type Conversation } from "@/lib/chat";
import { formatDateTime, formatDay, todayInTashkent } from "@/lib/dates";
import { formatUZS } from "@/lib/format";
import { disputeCategories, handoverActions, hasHandoverRecords, type HandoverRecord, type Kit } from "@/lib/handover";
import { DisputeCard, DisputeOpenDialog, disputeKey } from "./dispute-panel";
import { HandoverDialog } from "./handover-form";
import { HandoverRecords } from "./handover-records";
import { StatusBadge } from "./status-badge";

const bookingKey = (id: string) => ["booking", id] as const;
const recordsKey = (id: string) => ["booking", id, "handovers"] as const;
/** Host qabul qilmasa, shuncha soatdan keyin bron avtomatik yakunlanadi (backend `return_confirm_hours`). */
const RETURN_CONFIRM_HOURS = 48;

/** Bron sahifasi (TZ 9.4): holat, narx, aloqa, tarix va shu holatda ruxsat etilgan amallar. */
export function BookingDetail({ bookingId, userId }: { bookingId: string; userId: string }) {
  const { locale, dict } = useI18n();
  const t = dict.bookings;
  const errorMessage = useErrorMessage();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [dialog, setDialog] = useState<"cancel" | "reject" | "start" | "complete" | null>(null);
  const [handover, setHandover] = useState<"HANDOVER" | "RETURN" | null>(null);
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [depositReturned, setDepositReturned] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);

  const query = useQuery({
    queryKey: bookingKey(bookingId),
    queryFn: () => request<Booking>(backendUrl(`/bookings/${bookingId}`)),
    // Payme'dan qaytganda to'lov tasdig'i (PerformTransaction) bir necha soniya kechikishi mumkin.
    refetchInterval: (q) => (q.state.data?.status === "AWAITING_PAYMENT" ? 5000 : false),
  });

  const booking = query.data;
  const viewer = booking ? viewerOf(booking, userId) : null;
  const withRecords = booking ? hasHandoverRecords(booking.status) : false;

  // Dalolatnomalar faqat topshirishdan keyin bor.
  const records = useQuery({
    queryKey: recordsKey(bookingId),
    queryFn: () => request<HandoverRecord[]>(backendUrl(`/bookings/${bookingId}/handovers`)),
    enabled: withRecords,
  });

  // E'londagi komplekt: topshirish formasini oldindan to'ldirish va dalolatnomani solishtirish uchun.
  // Host o'z e'lonini har qanday holatda ko'radi; renter — faqat ochiq (faol) e'lonni, bo'lmasa solishtirish backend matnidan.
  const listingKit = useQuery({
    queryKey: ["booking", bookingId, "listing-kit"],
    queryFn: () =>
      request<Kit>(backendUrl(viewer === "HOST" ? `/host/listings/${booking?.listing.id}` : `/listings/${booking?.listing.slug}`)),
    enabled: viewer !== null && (withRecords || booking?.status === "PAID"),
    retry: false,
    staleTime: 5 * 60_000,
  });

  const refresh = (updated: Booking) => {
    queryClient.setQueryData(bookingKey(bookingId), updated);
    void queryClient.invalidateQueries({ queryKey: ["bookings"] });
    void queryClient.invalidateQueries({ queryKey: recordsKey(bookingId) });
  };

  const action = useMutation({
    mutationFn: ({ path, json }: { path: string; json?: unknown }) =>
      request<Booking>(backendUrl(`/bookings/${bookingId}/${path}`), { method: "POST", json }),
    onSuccess: (updated) => {
      refresh(updated);
      setDialog(null);
      toast.success(t.done);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const pay = useMutation({
    mutationFn: () => request<{ checkout_url: string }>(backendUrl(`/bookings/${bookingId}/pay`), { method: "POST" }),
    onSuccess: ({ checkout_url }) => {
      if (!isPaymeCheckoutUrl(checkout_url)) {
        toast.error(t.badPaymentUrl);
        return;
      }
      window.location.assign(checkout_url);
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  // Bron bo'yicha suhbat: bor bo'lsa o'sha, bo'lmasa yangisi ochiladi (backend ON CONFLICT DO NOTHING).
  const openChat = useMutation({
    mutationFn: () => request<Conversation>(backendUrl("/conversations"), { method: "POST", json: { booking_id: bookingId } }),
    onSuccess: (c) => {
      // Yangi suhbat ro'yxatda ham ko'rinsin (kesh suhbat ochilishidan oldin olingan bo'lishi mumkin).
      void queryClient.invalidateQueries({ queryKey: chatKeys.list });
      router.push(localePath(locale, `/messages/${c.id}`));
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  if (query.isPending) return <Skeleton className="h-96 rounded-3xl" />;
  if (query.isError) {
    return <p role="alert" className="rounded-2xl bg-rose-50 p-4 text-rose-700">{errorMessage(query.error)}</p>;
  }

  const b = query.data;
  const today = todayInTashkent();
  const can = viewer ? bookingActions(b.status, viewer) : { approve: false, reject: false, pay: false, cancel: false };
  const ho = viewer
    ? handoverActions(b.status, viewer, b.start_date, today)
    : { handOver: false, handOverFrom: null, confirmStart: false, returnConsole: false, complete: false };
  const categories = viewer ? disputeCategories(b.status, viewer, b.end_date, today) : [];
  const hadDispute = b.events.some((e) => e.to_status === "DISPUTED");
  const handoverRecord = records.data?.find((r) => r.kind === "HANDOVER") ?? null;
  const kit: Kit | null = listingKit.data ?? null;
  const hint =
    ho.handOverFrom ? formatMessage(dict.handover.handOverFrom, { date: formatDay(ho.handOverFrom, locale) })
    : ho.confirmStart ? dict.handover.confirmStartHint
    : ho.complete ? dict.handover.completeHint
    : viewer === "HOST" && b.status === "READY_FOR_HANDOVER" ? dict.handover.waitingRenter
    : viewer === "RENTER" && b.status === "RETURN_PENDING" ? formatMessage(dict.handover.waitingHost, { hours: RETURN_CONFIRM_HOURS })
    : ho.returnConsole ? formatMessage(dict.handover.returnDue, { date: formatDay(b.end_date, locale) })
    : null;
  const other = viewer === "HOST" ? { role: t.renter, user: b.renter } : { role: t.host, user: b.host };
  const busy = action.isPending || pay.isPending;

  return (
    <div className="grid gap-6">
      <Link href={localePath(locale, "/bookings")} className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" />
        {t.back}
      </Link>

      <header className="flex flex-wrap items-center gap-4 rounded-3xl border bg-white p-4 shadow-sm">
        <div className="relative size-20 shrink-0 overflow-hidden rounded-2xl bg-muted">
          {b.listing.main_image_url && (
            <Image src={b.listing.main_image_url} alt="" fill unoptimized sizes="80px" className="object-cover" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="font-bold">
            <Link href={localePath(locale, `/listing/${b.listing.slug}`)} className="hover:text-primary">
              {b.listing.title}
            </Link>
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <StatusBadge status={b.status} />
            {b.expires_at && can.cancel && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <ClockIcon className="size-3.5" aria-hidden />
                {formatMessage(t.deadline, { date: formatDateTime(b.expires_at, locale) })}
              </span>
            )}
          </div>
        </div>
        {viewer && (
          <Button variant="secondary" disabled={openChat.isPending} onClick={() => openChat.mutate()}>
            <MessageCircleIcon />
            {dict.chat.writeToChat}
          </Button>
        )}
      </header>

      {b.rejection_reason && (
        <p className="rounded-2xl bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {formatMessage(t.rejectionReason, { reason: b.rejection_reason })}
        </p>
      )}
      {b.cancelled_by && (
        <p className="rounded-2xl bg-muted px-4 py-3 text-sm text-muted-foreground">
          {formatMessage(t.cancelledBy, { party: t.actors[b.cancelled_by] })}
          {b.cancel_reason ? ` — ${b.cancel_reason}` : ""}
        </p>
      )}

      {hint && (
        <p className="flex items-start gap-2 rounded-2xl bg-primary/5 px-4 py-3 text-sm text-primary">
          <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
          {hint}
        </p>
      )}

      {(can.pay || can.approve || can.reject || can.cancel || ho.handOver || ho.confirmStart || ho.returnConsole || ho.complete || categories.length > 0) && (
        <div className="flex flex-wrap gap-2">
          {ho.handOver && (
            <Button size="lg" disabled={busy} onClick={() => setHandover("HANDOVER")}>
              <PackageCheckIcon />
              {dict.handover.handOver}
            </Button>
          )}
          {ho.confirmStart && (
            <Button size="lg" disabled={busy} onClick={() => setDialog("start")}>
              <CheckIcon />
              {dict.handover.confirmStart}
            </Button>
          )}
          {ho.returnConsole && (
            <Button size="lg" disabled={busy} onClick={() => setHandover("RETURN")}>
              <UndoIcon />
              {dict.handover.returnConsole}
            </Button>
          )}
          {ho.complete && (
            <Button size="lg" disabled={busy} onClick={() => { setDepositReturned(false); setDialog("complete"); }}>
              <CheckIcon />
              {dict.handover.complete}
            </Button>
          )}
          {categories.length > 0 && (
            <Button size="lg" variant="outline" className="border-rose-200 text-rose-700 hover:bg-rose-50 hover:text-rose-700" disabled={busy} onClick={() => setDisputeOpen(true)}>
              <AlertTriangleIcon />
              {dict.dispute.open}
            </Button>
          )}
          {can.pay && (
            <Button size="lg" disabled={busy} onClick={() => pay.mutate()}>
              <CreditCardIcon />
              {pay.isPending ? t.paying : `${t.pay} · ${formatUZS(b.total_amount, locale)}`}
            </Button>
          )}
          {can.approve && (
            <Button size="lg" disabled={busy} onClick={() => action.mutate({ path: "approve" })}>
              <CheckIcon />
              {t.approve}
            </Button>
          )}
          {can.reject && (
            <Button size="lg" variant="outline" disabled={busy} onClick={() => { setReason(""); setReasonError(null); setDialog("reject"); }}>
              <XIcon />
              {t.reject}
            </Button>
          )}
          {can.cancel && (
            <Button size="lg" variant="ghost" className="text-destructive hover:bg-rose-50 hover:text-destructive" disabled={busy} onClick={() => setDialog("cancel")}>
              {t.cancel}
            </Button>
          )}
        </div>
      )}

      {b.status === "COMPLETED" && viewer && <BookingReviews bookingId={bookingId} viewer={viewer} />}

      {hadDispute && viewer && <DisputeCard bookingId={bookingId} viewer={viewer} />}

      {withRecords && (
        <Card title={dict.handover.records}>
          {records.isPending ? (
            <Skeleton className="h-40 rounded-2xl" />
          ) : records.isError ? (
            <p role="alert" className="text-sm text-rose-700">{dict.handover.loadError}</p>
          ) : (
            <HandoverRecords records={records.data} listingKit={kit} />
          )}
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title={t.period}>
          <dl className="grid gap-2.5 text-sm">
            <Row
              label={t.period}
              value={`${formatDay(b.start_date, locale)} — ${formatDay(b.end_date, locale)} (${formatMessage(t.days, { count: b.days })})`}
            />
            <Row label={t.receive} value={b.fulfillment === "DELIVERY" ? dict.booking.delivery : dict.booking.pickup} />
            {b.delivery_address && <Row label={t.address} value={b.delivery_address} />}
            {b.renter_note && <Row label={t.note} value={b.renter_note} />}
          </dl>
        </Card>

        <Card title={t.payment}>
          <dl className="grid gap-2.5 text-sm">
            <Row label={formatMessage(t.rental, { days: b.days, price: formatUZS(b.daily_price, locale) })} value={formatUZS(b.rental_amount, locale)} />
            {b.delivery_fee > 0 && <Row label={t.deliveryFee} value={formatUZS(b.delivery_fee, locale)} />}
            <div className="flex justify-between border-t pt-2.5 font-bold">
              <dt>{t.total}</dt>
              <dd>{formatUZS(b.total_amount, locale)}</dd>
            </div>
            {b.deposit_amount > 0 && (
              <>
                <Row label={t.deposit} value={formatUZS(b.deposit_amount, locale)} />
                <Row label={dict.deposit.title} value={dict.deposit.statuses[b.deposit_status]} />
              </>
            )}
            {viewer === "HOST" && b.commission_amount != null && b.host_payout_amount != null && (
              <>
                <Row label={t.commission} value={`− ${formatUZS(b.commission_amount, locale)}`} />
                <Row label={t.payout} value={formatUZS(b.host_payout_amount, locale)} />
              </>
            )}
          </dl>
          {b.deposit_amount > 0 && <p className="mt-2.5 text-xs text-muted-foreground">{dict.deposit.note}</p>}
        </Card>

        <Card title={other.role}>
          <p className="font-semibold">
            {other.user.first_name} {other.user.last_name_initial}
          </p>
          {/* Host so'rovni tasdiqlashdan oldin ijarachi qanday ijarachi bo'lganini, ijarachi esa egasini ko'radi. */}
          {viewer && (
            <div className="mt-2">
              <UserRating userId={other.user.id} role={viewer === "HOST" ? "RENTER" : "HOST"} />
            </div>
          )}
          <h3 className="mt-4 mb-2 text-sm font-semibold">{t.contacts}</h3>
          {b.contacts ? (
            <div className="grid gap-2 text-sm">
              <p className="flex items-center gap-2">
                <PhoneIcon className="size-4 text-primary" aria-hidden />
                <a href={`tel:${viewer === "HOST" ? b.contacts.renter_phone : b.contacts.host_phone}`} className="font-medium hover:text-primary">
                  {viewer === "HOST" ? b.contacts.renter_phone : b.contacts.host_phone}
                </a>
              </p>
              {b.contacts.pickup_address && (
                <p className="flex items-start gap-2">
                  <MapPinIcon className="mt-0.5 size-4 text-primary" aria-hidden />
                  {b.contacts.pickup_address}
                </p>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{t.contactsHidden}</p>
          )}
        </Card>

        <Card title={t.history}>
          <ol className="grid gap-3">
            {b.events.map((e, i) => (
              <li key={`${e.created_at}-${i}`} className="relative pl-5 text-sm">
                <span className="absolute top-1.5 left-0 size-2 rounded-full bg-primary" aria-hidden />
                <p className="font-medium">{t.statuses[e.to_status]}</p>
                <p className="text-xs text-muted-foreground">
                  {t.actors[e.actor]} · {formatDateTime(e.created_at, locale)}
                </p>
                {e.note && <p className="mt-0.5 text-xs text-muted-foreground">{e.note}</p>}
              </li>
            ))}
          </ol>
        </Card>
      </div>

      <Dialog open={dialog !== null} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent showCloseButton={false} className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {dialog === "reject" ? t.reject : dialog === "start" ? dict.handover.confirmStart : dialog === "complete" ? dict.handover.complete : t.cancel}
            </DialogTitle>
            {dialog === "cancel" && <DialogDescription>{t.cancelConfirm}</DialogDescription>}
            {dialog === "start" && <DialogDescription>{dict.handover.confirmStartDialog}</DialogDescription>}
            {dialog === "complete" && <DialogDescription>{dict.handover.completeDialog}</DialogDescription>}
          </DialogHeader>
          {dialog === "reject" && (
            <label className="grid gap-1.5 text-sm">
              <span className="font-medium">{t.rejectReason}</span>
              <textarea
                rows={3}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t.rejectReasonPlaceholder}
                className="rounded-xl border border-input px-3 py-2 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30"
              />
              {reasonError && <span role="alert" className="text-xs text-destructive">{reasonError}</span>}
            </label>
          )}
          {dialog === "complete" && b.deposit_status === "HELD" && (
            <CheckRow id="deposit-returned" checked={depositReturned} onChange={setDepositReturned}>
              {formatMessage(dict.handover.depositReturned, { amount: formatUZS(b.deposit_amount, locale) })}
            </CheckRow>
          )}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDialog(null)}>{t.back}</Button>
            <Button
              variant={dialog === "cancel" ? "destructive" : "default"}
              disabled={action.isPending}
              onClick={() => {
                if (dialog === "reject") {
                  if (reason.trim().length < 3) {
                    setReasonError(t.reasonTooShort);
                    return;
                  }
                  action.mutate({ path: "reject", json: { reason: reason.trim() } });
                } else if (dialog === "start") {
                  action.mutate({ path: "start" });
                } else if (dialog === "complete") {
                  action.mutate({ path: "complete", json: { deposit_returned: depositReturned } });
                } else {
                  action.mutate({ path: "cancel" });
                }
              }}
            >
              {t.confirm}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <HandoverDialog
        kind={handover ?? "HANDOVER"}
        booking={b}
        initialKit={handover === "RETURN" ? handoverRecord : kit}
        open={handover !== null}
        onOpenChange={(open) => !open && setHandover(null)}
        onDone={(updated) => {
          refresh(updated);
          setHandover(null);
          toast.success(t.done);
        }}
      />
      {viewer && (
        <DisputeOpenDialog
          booking={b}
          viewer={viewer}
          categories={categories}
          open={disputeOpen}
          onOpenChange={setDisputeOpen}
          onDone={() => {
            setDisputeOpen(false);
            void queryClient.invalidateQueries({ queryKey: bookingKey(bookingId) });
            void queryClient.invalidateQueries({ queryKey: disputeKey(bookingId) });
            void queryClient.invalidateQueries({ queryKey: ["bookings"] });
            toast.success(t.done);
          }}
        />
      )}
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-3xl border bg-white p-5 shadow-sm">
      <h2 className="mb-4 font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}
