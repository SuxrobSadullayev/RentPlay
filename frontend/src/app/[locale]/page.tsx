import type { Metadata } from "next";
import { ArrowRightIcon, CalendarCheckIcon, ChevronRightIcon, Gamepad2Icon, PackageSearchIcon, SearchIcon } from "lucide-react";
import Link from "next/link";
import heroImage from "../../../public/hero/living-room-ps5.jpg";
import { Suspense, type ReactNode } from "react";
import { HeroCarousel, type HeroSlide } from "@/components/home/hero-carousel";
import { HeroSearch } from "@/components/home/hero-search";
import { EmptyState } from "@/components/empty-state";
import { ListingCard } from "@/components/listings/listing-card";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries/uz";
import { getDictionary } from "@/i18n/get-dictionary";
import { localeAlternates, localePath } from "@/i18n/paths";
import { getCities, getModelSummary, getNewestListings } from "@/lib/api/public";
import { catalogSearch } from "@/lib/catalog-params";
import { formatUZS } from "@/lib/format";
import { buildPromoSlides, PROMO_GROUPS, promoHref, type PromoSlide } from "@/lib/promo";
import { cn } from "@/lib/utils";

/** TZ 4.3: bosh sahifadagi kategoriyalar. Bosilganda katalog shu model bilan ochiladi. */
const CATEGORY_MODELS = ["PS5", "PS5_SLIM", "PS5_PRO", "PS4", "PS4_SLIM", "PS4_PRO"] as const;
const SEARCH_MODELS = ["PS5", "PS5_DIGITAL", "PS5_SLIM", "PS5_SLIM_DIGITAL", "PS5_PRO", "PS4", "PS4_SLIM", "PS4_PRO"] as const;

/** Sarlavha va tavsif layout'dan; bu yerda faqat canonical + hreflang (har sahifa o'zinikini beradi). */
export async function generateMetadata(): Promise<Metadata> {
  const { locale } = await getDictionary();
  return { alternates: localeAlternates(locale, "/") };
}

export default async function HomePage() {
  const { locale, dict } = await getDictionary();
  const t = dict.home;

  const steps = [
    { icon: SearchIcon, ...t.steps.find },
    { icon: CalendarCheckIcon, ...t.steps.book },
    { icon: Gamepad2Icon, ...t.steps.play },
  ];

  const heroContent = (
    <>
      <h1 className="max-w-3xl text-4xl leading-[1.08] font-extrabold drop-shadow-sm sm:text-6xl">{t.heroTitle}</h1>
      <p className="max-w-xl text-base text-white/85 sm:text-lg">{t.heroSubtitle}</p>
      <div className="mt-6 w-full">
        {/* Backend ma'lumoti (shaharlar) kelguncha sahifa kutmaydi: o'rnida skeleton turadi. */}
        <Suspense fallback={<Skeleton className="mx-auto h-[4.25rem] w-full max-w-4xl rounded-full bg-white/90" />}>
          <HeroSearchWithCities locale={locale} dict={dict} />
        </Suspense>
      </div>
    </>
  );

  return (
    <>
      {/* Hero (TZ 4.2): header ostidan boshlanadi (-mt-16), fonda aylanuvchi PlayStation reklamasi. */}
      <section data-hero className="relative -mt-16 overflow-hidden pt-16">
        {/* Narxlar backend'dan kelguncha — xuddi shu hero, faqat narxsiz PS5 slaydi bilan. */}
        <Suspense fallback={<HeroCarousel slides={[ps5Fallback(locale, dict)]} labels={t.promo}>{heroContent}</HeroCarousel>}>
          <HeroWithPromo locale={locale} dict={dict}>
            {heroContent}
          </HeroWithPromo>
        </Suspense>
      </section>

      <Section
        id="featured"
        title={t.featuredTitle}
        subtitle={t.featuredSubtitle}
        action={
          <Link href={localePath(locale, "/catalog")} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "bg-white")}>
            {t.seeAll}
            <ChevronRightIcon />
          </Link>
        }
      >
        <Suspense fallback={<ListingGridSkeleton />}>
          <NewestListings locale={locale} dict={dict} />
        </Suspense>
      </Section>

      <Section id="models" title={t.categoriesTitle} subtitle={t.categoriesSubtitle}>
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
          {CATEGORY_MODELS.map((model) => (
            <li key={model}>
              <Link
                href={localePath(locale, `/catalog?console_model=${model}`)}
                className="group flex h-full flex-col items-center gap-3 rounded-2xl border bg-white p-5 text-center shadow-sm transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg hover:shadow-primary/10"
              >
                <span className="flex size-12 items-center justify-center rounded-2xl bg-accent text-primary transition group-hover:bg-primary group-hover:text-white">
                  <Gamepad2Icon className="size-6" aria-hidden />
                </span>
                <span className="text-sm font-semibold">{dict.consoleModels[model]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="how-it-works" title={t.howItWorksTitle} subtitle={t.howItWorksSubtitle}>
        <ol className="grid gap-5 md:grid-cols-3">
          {steps.map(({ icon: Icon, title, text }, index) => (
            <li key={title} className="relative rounded-2xl border bg-white p-6 shadow-sm">
              <span className="absolute top-5 right-5 font-heading text-4xl font-extrabold text-slate-100">{index + 1}</span>
              <span className="mb-5 flex size-12 items-center justify-center rounded-2xl bg-accent text-primary">
                <Icon aria-hidden className="size-6" />
              </span>
              <h3 className="mb-1.5 text-lg font-bold">{title}</h3>
              <p className="text-sm text-muted-foreground">{text}</p>
            </li>
          ))}
        </ol>
      </Section>

      <section className="mx-auto w-full max-w-7xl px-4 pt-4 pb-20 sm:px-6">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0b1d5c] via-[#163fc7] to-primary p-8 text-white sm:p-12">
          <Gamepad2Icon aria-hidden className="absolute -right-8 -bottom-10 size-64 rotate-[-15deg] text-white/10" />
          <div className="relative max-w-xl space-y-4">
            <h2 className="text-3xl font-extrabold sm:text-4xl">{t.hostTitle}</h2>
            <p className="text-white/80">{t.hostText}</p>
            <Link href={localePath(locale, "/host")} className={cn(buttonVariants({ size: "lg" }), "bg-white text-primary shadow-none hover:bg-white/90")}>
              {t.startHosting}
              <ArrowRightIcon />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}

async function HeroSearchWithCities({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  const cities = await getCities();
  return (
    <HeroSearch
      cities={cities.map((c) => ({ id: c.id, name: locale === "ru" ? c.name_ru : c.name_uz }))}
      models={SEARCH_MODELS.map((m) => ({ value: m, label: dict.consoleModels[m] }))}
    />
  );
}

async function NewestListings({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  const listings = await getNewestListings(8);
  if (listings.length === 0) {
    return (
      <EmptyState icon={<PackageSearchIcon />} title={dict.home.featuredEmptyTitle} text={dict.home.featuredEmptyText}>
        <Link href={localePath(locale, "/host")} className={cn(buttonVariants({ size: "sm" }), "mt-2")}>
          {dict.home.startHosting}
        </Link>
      </EmptyState>
    );
  }
  return (
    <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {listings.map((listing) => (
        <li key={listing.id}>
          <ListingCard listing={listing} locale={locale} dict={dict} />
        </li>
      ))}
    </ul>
  );
}

function ListingGridSkeleton() {
  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} className="aspect-[4/5] rounded-2xl" />
      ))}
    </div>
  );
}

/**
 * Reklama slaydlari (jonli narx va e'lonlar soni bilan). Rasm faqat PS5 slaydida — litsenziyasi tekshirilgan foto
 * (Unsplash License, muallif — Samuel Regan-Asante). Boshqa slaydlar rasmsiz: Sony logotipi yoki rasmiy
 * reklama rasmlari ishlatilmaydi, model nomi esa faqat matnda (mahsulotni nomi bilan atash).
 */
async function HeroWithPromo({ locale, dict, children }: { locale: Locale; dict: Dictionary; children: ReactNode }) {
  const summary = await getModelSummary();
  const slides = buildPromoSlides(summary).map((slide) => toHeroSlide(slide, locale, dict));
  return (
    <HeroCarousel slides={slides} labels={dict.home.promo}>
      {children}
    </HeroCarousel>
  );
}

const SLIDE_LOOK: Record<PromoSlide["id"], Pick<HeroSlide, "image" | "tone">> = {
  ps5: { image: heroImage, tone: "blue" },
  ps5pro: { image: null, tone: "violet" },
  ps4: { image: null, tone: "teal" },
  host: { image: null, tone: "blue" },
};

function toHeroSlide(slide: PromoSlide, locale: Locale, dict: Dictionary): HeroSlide {
  const t = dict.home.promo;
  const href = localePath(locale, promoHref(slide));
  if (slide.id === "host") {
    const { title, text, cta } = t.slides.host;
    return { id: slide.id, ...SLIDE_LOOK.host, title, text, price: null, count: null, cta: { label: cta, href } };
  }
  return {
    id: slide.id,
    ...SLIDE_LOOK[slide.id],
    ...t.slides[slide.id],
    price: t.priceFrom.replace("{price}", formatUZS(slide.minPrice, locale)),
    count: t.count.replace("{count}", String(slide.count)),
    cta: { label: t.see, href },
  };
}

/** Yuklanish paytidagi va backend ishlamay qolgandagi slayd: narxsiz, PS5 katalogiga olib boradi. */
function ps5Fallback(locale: Locale, dict: Dictionary): HeroSlide {
  const models = PROMO_GROUPS.find((g) => g.id === "ps5")?.models ?? [];
  return {
    id: "ps5",
    ...SLIDE_LOOK.ps5,
    ...dict.home.promo.slides.ps5,
    price: null,
    count: null,
    cta: { label: dict.home.promo.see, href: localePath(locale, `/catalog${catalogSearch({ console_model: [...models] })}`) },
  };
}

function Section({
  id,
  title,
  subtitle,
  action,
  children,
}: {
  /** Bo'lim id'si — sarlavha id'si shundan (`<id>-title`). Matndan yasalmaydi: kirillcha sarlavhada `\W` hammasini
   *  o'chirib, bo'limlar bir xil "--title" id oladi (rus tilida axe "landmark-unique" xatosi). */
  id: string;
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const headingId = `${id}-title`;
  return (
    <section id={id} aria-labelledby={headingId} className="mx-auto w-full max-w-7xl scroll-mt-20 px-4 py-10 sm:px-6 sm:py-12">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h2 id={headingId} className="text-2xl font-extrabold sm:text-3xl">
            {title}
          </h2>
          {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
