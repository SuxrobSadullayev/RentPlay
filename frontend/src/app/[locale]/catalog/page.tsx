import { ChevronLeftIcon, ChevronRightIcon, SearchXIcon, WifiOffIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { CatalogFilterPanel } from "@/components/catalog/catalog-filters";
import { SortSelect } from "@/components/catalog/sort-select";
import { EmptyState } from "@/components/empty-state";
import { ListingCard } from "@/components/listings/listing-card";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getDictionary } from "@/i18n/get-dictionary";
import { formatMessage } from "@/i18n/format-message";
import { localeAlternates, localePath } from "@/i18n/paths";
import { getCities, searchListings } from "@/lib/api/public";
import { catalogSearch, PAGE_SIZE, parseCatalogParams, type CatalogFilters } from "@/lib/catalog-params";
import { cn } from "@/lib/utils";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata(): Promise<Metadata> {
  const { locale, dict } = await getDictionary();
  return {
    title: dict.catalog.metaTitle,
    description: dict.catalog.metaDescription,
    alternates: localeAlternates(locale, "/catalog"),
  };
}

/**
 * Katalog (TZ 5). Sarlavha darhol (statik qobiq), natijalar esa URL'ga bog'liq — Suspense ichida
 * serverda hisoblanadi. Filtr o'zgarganda faqat shu qism qayta yuklanadi.
 */
export default async function CatalogPage({ searchParams }: { searchParams: SearchParams }) {
  const { dict } = await getDictionary();
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6">
      <h1 className="mb-6 text-3xl font-extrabold sm:text-4xl">{dict.catalog.title}</h1>
      <Suspense fallback={<CatalogSkeleton />}>
        <Catalog searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Catalog({ searchParams }: { searchParams: SearchParams }) {
  const { locale, dict } = await getDictionary();
  const raw = await searchParams;
  // "Bugun" (o'tgan sanalarni tashlash uchun) har so'rovda yangidan — oldindan render qilingan qiymat eskirib qoladi.
  await connection();
  const filters = parseCatalogParams(raw);
  const [cities, result] = await Promise.all([getCities(), searchListings(filters)]);
  const search = catalogSearch(filters);
  const t = dict.catalog;

  return (
    <div className="grid gap-6 lg:grid-cols-[18rem_1fr] lg:items-start">
      {/* key: URL o'zgarsa forma yangi filtrlardan qayta boshlanadi. */}
      <CatalogFilterPanel
        key={search}
        filters={filters}
        cities={cities.map((c) => ({ id: c.id, name: locale === "ru" ? c.name_ru : c.name_uz }))}
      />

      <section aria-live="polite" className="min-w-0">
        <div className="mb-4 flex items-center justify-between gap-3">
          {/* Sarlavhalar tartibi: h1 (katalog) → h2 (natijalar) → h3 (e'lon kartochkasi). */}
          <h2 className="text-sm font-normal text-muted-foreground">
            {result.ok && formatMessage(t.resultCount, { count: result.total })}
          </h2>
          <SortSelect key={search} filters={filters} />
        </div>

        {!result.ok ? (
          <EmptyState icon={<WifiOffIcon />} title={t.loadError} text="" />
        ) : result.items.length === 0 ? (
          <EmptyState icon={<SearchXIcon />} title={t.emptyTitle} text={t.emptyHint}>
            <Link href={localePath(locale, "/catalog")} className={cn(buttonVariants({ size: "sm" }), "mt-2")}>
              {t.clearFilters}
            </Link>
          </EmptyState>
        ) : (
          <>
            <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {result.items.map((listing) => (
                <li key={listing.id}>
                  <ListingCard listing={listing} locale={locale} dict={dict} />
                </li>
              ))}
            </ul>
            <Pagination filters={filters} total={result.total} />
          </>
        )}
      </section>
    </div>
  );
}

async function Pagination({ filters, total }: { filters: CatalogFilters; total: number }) {
  const { locale, dict } = await getDictionary();
  const pages = Math.ceil(total / PAGE_SIZE);
  if (pages <= 1) return null;
  const href = (page: number) => localePath(locale, `/catalog${catalogSearch({ ...filters, page })}`);
  const prev = filters.page > 1;
  const next = filters.page < pages;
  const btn = cn(buttonVariants({ variant: "outline" }), "bg-white");

  return (
    <nav aria-label={dict.catalog.pageOf} className="mt-8 flex items-center justify-center gap-3">
      {prev ? (
        <Link href={href(filters.page - 1)} className={btn} rel="prev">
          <ChevronLeftIcon />
          {dict.catalog.prev}
        </Link>
      ) : (
        <span className={cn(btn, "pointer-events-none opacity-40")}>
          <ChevronLeftIcon />
          {dict.catalog.prev}
        </span>
      )}
      <span className="text-sm text-muted-foreground">
        {formatMessage(dict.catalog.pageOf, { page: filters.page, total: pages })}
      </span>
      {next ? (
        <Link href={href(filters.page + 1)} className={btn} rel="next">
          {dict.catalog.next}
          <ChevronRightIcon />
        </Link>
      ) : (
        <span className={cn(btn, "pointer-events-none opacity-40")}>
          {dict.catalog.next}
          <ChevronRightIcon />
        </span>
      )}
    </nav>
  );
}

function CatalogSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
      <Skeleton className="hidden h-[36rem] rounded-2xl lg:block" />
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="aspect-[4/5] rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
