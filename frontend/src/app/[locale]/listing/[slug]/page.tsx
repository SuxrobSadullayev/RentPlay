import { BadgeCheckIcon, CheckIcon, ChevronRightIcon, MapPinIcon, StarIcon, XIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { AvailabilityCalendar } from "@/components/listing/availability-calendar";
import { Gallery } from "@/components/listing/gallery";
import { BookingWidget, type ViewerState } from "@/components/booking/booking-widget";
import { ListingReviewsMore } from "@/components/reviews/listing-reviews-more";
import { ReviewCard } from "@/components/reviews/review-card";
import { Stars } from "@/components/reviews/stars";
import { UserRating } from "@/components/reviews/user-rating";
import { Skeleton } from "@/components/ui/skeleton";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries/uz";
import { formatMessage } from "@/i18n/format-message";
import { getDictionary } from "@/i18n/get-dictionary";
import { localeAlternates, localePath } from "@/i18n/paths";
import { getBusyRanges, getListing, getListingReviews, type ListingDetail } from "@/lib/api/public";
import { formatDate, todayInTashkent } from "@/lib/dates";
import { getCurrentUser } from "@/lib/auth/session";
import { formatUZS, tiyinToSum } from "@/lib/format";

type Params = Promise<{ locale: string; slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const { locale, dict } = await getDictionary();
  const listing = await getListing(slug);
  if (!listing) return { title: dict.listingPage.notFoundTitle, robots: { index: false } };
  const price = formatUZS(listing.daily_price, locale);
  const place = locale === "ru" ? listing.city.name_ru : listing.city.name_uz;
  const description = `${dict.consoleModels[listing.console_model]} · ${place} · ${price} ${dict.listingPage.perDay}`;
  const image = listing.images[0];
  return {
    title: listing.title,
    description,
    alternates: localeAlternates(locale, `/listing/${listing.slug}`),
    openGraph: { title: listing.title, description, images: image ? [{ url: image.url, width: image.width, height: image.height }] : [] },
  };
}

/**
 * E'lon sahifasi (TZ 6). Slug URL'dan keladi, shuning uchun hammasi Suspense ichida:
 * sahifa qobig'i darhol chiqadi, e'lon ma'lumotlari serverda keshdan (yoki backend'dan) to'ladi.
 */
export default function ListingPage({ params }: { params: Params }) {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6">
      <Suspense fallback={<ListingSkeleton />}>
        <Listing params={params} />
      </Suspense>
    </div>
  );
}

async function Listing({ params }: { params: Params }) {
  const { slug } = await params;
  const { locale, dict } = await getDictionary();
  const listing = await getListing(slug);
  if (!listing) notFound();

  const t = dict.listingPage;
  // Kalendardagi "bugun" har so'rovda yangidan hisoblanadi.
  await connection();
  const today = todayInTashkent();
  const [busy, reviews, user] = await Promise.all([
    getBusyRanges(listing.id),
    getListingReviews(listing.id),
    getCurrentUser(),
  ]);
  const viewer: ViewerState = !user ? "guest" : user.id === listing.owner.id ? "owner" : "user";
  const place = [listing.city, listing.district]
    .filter((x): x is NonNullable<typeof x> => x != null)
    .map((x) => (locale === "ru" ? x.name_ru : x.name_uz))
    .join(", ");

  return (
    <article>
      <nav aria-label="breadcrumb" className="mb-4 flex items-center gap-1 text-sm text-muted-foreground">
        <Link href={localePath(locale, "/catalog")} className="hover:text-foreground">
          {t.breadcrumbCatalog}
        </Link>
        <ChevronRightIcon className="size-4" aria-hidden />
        <Link href={localePath(locale, `/catalog?console_model=${listing.console_model}`)} className="hover:text-foreground">
          {dict.consoleModels[listing.console_model]}
        </Link>
      </nav>

      <header className="mb-5">
        <h1 className="text-2xl font-extrabold sm:text-3xl">{listing.title}</h1>
        <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <RatingInline listing={listing} dict={dict} />
          <span className="inline-flex items-center gap-1">
            <MapPinIcon className="size-4" aria-hidden />
            {place}
          </span>
        </p>
      </header>

      <div className="grid gap-8 lg:grid-cols-[1fr_22rem] lg:items-start">
        <div className="grid min-w-0 gap-8">
          <Gallery photos={listing.images} title={listing.title} />

          <Card title={t.specs}>
            <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-2">
              <Spec label={t.model} value={dict.consoleModels[listing.console_model]} />
              <Spec label={t.condition} value={dict.conditions[listing.condition]} />
              {listing.manufacture_year && <Spec label={t.year} value={String(listing.manufacture_year)} />}
              <Spec label={t.controllers} value={String(listing.controllers_count)} />
            </dl>
            <h3 className="mt-6 mb-3 text-sm font-semibold">{t.kit}</h3>
            <ul className="flex flex-wrap gap-2 text-sm">
              <Kit ok={listing.has_hdmi_cable} label={t.hdmi} />
              <Kit ok={listing.has_power_cable} label={t.power} />
              <Kit ok={listing.has_charging_cable} label={t.charging} />
              {listing.accessories.map((a) => <Kit key={a} ok label={a} />)}
            </ul>
            {listing.games.length > 0 && (
              <>
                <h3 className="mt-6 mb-3 text-sm font-semibold">{t.games}</h3>
                <ul className="flex flex-wrap gap-2">
                  {listing.games.map((g) => (
                    <li key={g} className="rounded-full bg-accent px-3 py-1 text-xs font-medium text-accent-foreground">{g}</li>
                  ))}
                </ul>
              </>
            )}
          </Card>

          {listing.description && (
            <Card title={t.about}>
              <p className="text-sm leading-relaxed whitespace-pre-line text-foreground/90">{listing.description}</p>
            </Card>
          )}

          <Card title={t.availability}>
            <AvailabilityCalendar busy={busy} today={today} />
          </Card>

          <Card title={t.location}>
            <p className="flex items-center gap-2 font-medium">
              <MapPinIcon className="size-4 text-primary" aria-hidden />
              {place}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">{t.locationNote}</p>
          </Card>

          <Card title={t.reviews}>
            {!reviews || reviews.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t.noReviewsYet}</p>
            ) : (
              <>
                {reviews.summary.average != null && (
                  <div className="mb-5 flex items-center gap-4 rounded-2xl bg-muted/50 px-4 py-3">
                    <span className="text-3xl font-extrabold">{reviews.summary.average.toFixed(1)}</span>
                    <span className="grid gap-0.5">
                      <Stars
                        value={reviews.summary.average}
                        label={formatMessage(dict.reviews.starsLabel, { value: reviews.summary.average.toFixed(1) })}
                        size="lg"
                      />
                      <span className="text-xs text-muted-foreground">
                        {formatMessage(t.reviewsCount, { count: reviews.summary.count })}
                      </span>
                    </span>
                  </div>
                )}
                <ul className="grid gap-5">
                  {reviews.items.map((r) => (
                    <li key={r.id} className="border-b pb-5 last:border-0 last:pb-0">
                      <ReviewCard review={r} />
                    </li>
                  ))}
                  <ListingReviewsMore listingId={listing.id} shown={reviews.items.length} total={reviews.total} />
                </ul>
              </>
            )}
          </Card>
        </div>

        <aside className="grid gap-5 lg:sticky lg:top-20">
          <div className="rounded-3xl border bg-white p-5 shadow-lg shadow-slate-900/5">
            <BookingWidget
              listing={{
                id: listing.id,
                slug: listing.slug,
                daily_price: listing.daily_price,
                min_rental_days: listing.min_rental_days,
                max_rental_days: listing.max_rental_days ?? null,
                pickup_available: listing.pickup_available,
                delivery_available: listing.delivery_available,
              }}
              busy={busy}
              today={today}
              viewer={viewer}
            />
          </div>

          <Card title={t.pricing}>
            <dl className="grid gap-2.5 text-sm">
              <Spec label={t.deposit} value={formatUZS(listing.deposit_amount, locale)} />
              <Spec label={t.pickup} value={listing.pickup_available ? t.yes : t.no} />
              <Spec label={t.delivery} value={listing.delivery_available ? t.yes : t.no} />
              {listing.delivery_available && listing.delivery_price != null && (
                <Spec
                  label={t.deliveryPrice}
                  value={tiyinToSum(listing.delivery_price) === 0 ? t.deliveryFree : formatUZS(listing.delivery_price, locale)}
                />
              )}
              <Spec label={t.minDays} value={formatMessage(t.days, { count: listing.min_rental_days })} />
              {listing.max_rental_days != null && (
                <Spec label={t.maxDays} value={formatMessage(t.days, { count: listing.max_rental_days })} />
              )}
            </dl>
          </Card>

          <HostCard listing={listing} locale={locale} dict={dict} />
        </aside>
      </div>
    </article>
  );
}

function HostCard({ listing, locale, dict }: { listing: ListingDetail; locale: Locale; dict: Dictionary }) {
  const t = dict.listingPage;
  const owner = listing.owner;
  return (
    <Card title={t.host}>
      <div className="flex items-center gap-3">
        <Avatar name={owner.first_name} large />
        <div>
          <p className="font-semibold">
            {owner.first_name} {owner.last_name_initial}
          </p>
          <p className="text-xs text-muted-foreground">
            {formatMessage(t.memberSince, { date: formatDate(owner.member_since, locale) })}
          </p>
        </div>
      </div>
      {/* TZ 6.3 "Reyting": ijarachilar host haqida yozgan sharhlar (barcha e'lonlari bo'yicha). */}
      <div className="mt-3">
        <UserRating userId={owner.id} role="HOST" />
      </div>
      {owner.phone_verified && (
        <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700">
          <BadgeCheckIcon className="size-4" aria-hidden />
          {t.phoneVerified}
        </p>
      )}
    </Card>
  );
}

function RatingInline({ listing, dict }: { listing: ListingDetail; dict: Dictionary }) {
  if (listing.rating_avg == null || listing.rating_count === 0) {
    return <span>{dict.listingPage.noReviewsYet}</span>;
  }
  return (
    <span className="inline-flex items-center gap-1 font-medium text-foreground">
      <StarIcon className="size-4 fill-amber-400 text-amber-400" aria-hidden />
      {listing.rating_avg.toFixed(1)}
      <span className="font-normal text-muted-foreground">
        · {formatMessage(dict.listingPage.reviewsCount, { count: listing.rating_count })}
      </span>
    </span>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-3xl border bg-white p-5 shadow-sm sm:p-6">
      <h2 className="mb-4 text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Spec({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 border-b border-dashed pb-2 last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}

function Kit({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 ${ok ? "" : "text-muted-foreground line-through"}`}>
      {ok ? <CheckIcon className="size-3.5 text-success" aria-hidden /> : <XIcon className="size-3.5" aria-hidden />}
      {label}
    </li>
  );
}


function Avatar({ name, large }: { name: string; large?: boolean }) {
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full bg-accent font-bold text-primary ${large ? "size-12 text-lg" : "size-9 text-sm"}`}
    >
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

function ListingSkeleton() {
  return (
    <div className="grid gap-6">
      <Skeleton className="h-8 w-2/3 rounded-xl" />
      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <Skeleton className="aspect-[16/10] rounded-3xl" />
        <Skeleton className="h-80 rounded-3xl" />
      </div>
    </div>
  );
}

