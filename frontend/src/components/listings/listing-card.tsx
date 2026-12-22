import { ChevronRightIcon, ImageOffIcon, MapPinIcon, StarIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries/uz";
import { localePath } from "@/i18n/paths";
import type { ListingCard as ListingCardData } from "@/lib/api/public";
import { formatUZS } from "@/lib/format";

/** E'lon kartochkasi (TZ 4.4): rasm, model, shahar/tuman, kunlik narx, reyting, yetkazib berish. */
export function ListingCard({ listing, locale, dict }: { listing: ListingCardData; locale: Locale; dict: Dictionary }) {
  const place = [listing.city, listing.district]
    .filter((x): x is NonNullable<typeof x> => x != null)
    .map((x) => (locale === "ru" ? x.name_ru : x.name_uz))
    .join(", ");
  const tags = [
    dict.consoleModels[listing.console_model],
    listing.delivery_available ? dict.listing.delivery : null,
    listing.pickup_available ? dict.listing.pickup : null,
  ].filter(Boolean);

  return (
    <Link
      href={localePath(locale, `/listing/${listing.slug}`)}
      className="group flex flex-col overflow-hidden rounded-2xl border bg-card shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-slate-900/5"
    >
      <div className="relative aspect-[4/3] bg-muted">
        {listing.main_image ? (
          // Backend rasmni allaqachon WebP va ≤2000px qilib saqlaydi — qayta optimallashtirish shart emas.
          <Image
            src={listing.main_image.url}
            alt={listing.title}
            fill
            unoptimized
            sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover transition duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-1 text-xs text-muted-foreground">
            <ImageOffIcon className="size-6" aria-hidden />
            {dict.listing.noPhoto}
          </div>
        )}
        {listing.rating_avg != null && listing.rating_count > 0 && (
          <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-white/95 px-2 py-1 text-xs font-semibold shadow-sm">
            <StarIcon className="size-3.5 fill-amber-400 text-amber-400" aria-hidden />
            {listing.rating_avg.toFixed(1)}
            <span className="font-normal text-muted-foreground">({listing.rating_count})</span>
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="line-clamp-1 font-semibold">{listing.title}</h3>
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <MapPinIcon className="size-3.5" aria-hidden />
          {place}
        </p>
        <ul className="flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <li key={tag} className="rounded-full border px-2.5 py-0.5 text-[0.7rem] text-muted-foreground">
              {tag}
            </li>
          ))}
        </ul>
        <div className="mt-auto flex items-end justify-between border-t pt-3">
          <p>
            <span className="text-lg font-bold">{formatUZS(listing.daily_price, locale)}</span>{" "}
            <span className="text-xs text-muted-foreground">{dict.listing.perDay}</span>
          </p>
          <ChevronRightIcon className="size-5 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />
        </div>
      </div>
    </Link>
  );
}
