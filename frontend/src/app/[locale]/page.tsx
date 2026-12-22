import { ArrowRightIcon, CalendarCheckIcon, ChevronRightIcon, Gamepad2Icon, PackageSearchIcon, SearchIcon } from "lucide-react";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { HeroSearch } from "@/components/home/hero-search";
import { ListingCard } from "@/components/listings/listing-card";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries/uz";
import { getDictionary } from "@/i18n/get-dictionary";
import { localePath } from "@/i18n/paths";
import { getCities, getNewestListings } from "@/lib/api/public";
import { cn } from "@/lib/utils";

/** TZ 4.3: bosh sahifadagi kategoriyalar. Bosilganda katalog shu model bilan ochiladi. */
const CATEGORY_MODELS = ["PS5", "PS5_SLIM", "PS5_PRO", "PS4", "PS4_SLIM", "PS4_PRO"] as const;
const SEARCH_MODELS = ["PS5", "PS5_DIGITAL", "PS5_SLIM", "PS5_SLIM_DIGITAL", "PS5_PRO", "PS4", "PS4_SLIM", "PS4_PRO"] as const;

export default async function HomePage() {
  const { locale, dict } = await getDictionary();
  const t = dict.home;

  const steps = [
    { icon: SearchIcon, ...t.steps.find },
    { icon: CalendarCheckIcon, ...t.steps.book },
    { icon: Gamepad2Icon, ...t.steps.play },
  ];

  return (
    <>
      {/* Hero (TZ 4.2): header ostidan boshlanadi (-mt-16), pastda oq fonga silliq o'tadi. */}
      <section className="relative -mt-16 overflow-hidden pt-16">
        <HeroBackdrop />
        <div className="relative mx-auto flex max-w-5xl flex-col items-center gap-5 px-4 pt-16 pb-28 text-center text-white sm:pt-24 sm:pb-36">
          <h1 className="max-w-3xl text-4xl leading-[1.08] font-extrabold drop-shadow-sm sm:text-6xl">{t.heroTitle}</h1>
          <p className="max-w-xl text-base text-white/85 sm:text-lg">{t.heroSubtitle}</p>
          <div className="mt-6 w-full">
            {/* Backend ma'lumoti (shaharlar) kelguncha sahifa kutmaydi: o'rnida skeleton turadi. */}
            <Suspense fallback={<Skeleton className="mx-auto h-[4.25rem] w-full max-w-4xl rounded-full bg-white/90" />}>
              <HeroSearchWithCities locale={locale} dict={dict} />
            </Suspense>
          </div>
        </div>
      </section>

      <Section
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

      <Section title={t.categoriesTitle} subtitle={t.categoriesSubtitle}>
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

/** Hero foni: rasmsiz, faqat CSS — chuqur ko'k gradient, yorug' dog'lar, katta joystik siluetlari va pastda oq fonga o'tish. */
function HeroBackdrop() {
  return (
    <div aria-hidden className="absolute inset-0">
      <div className="absolute inset-0 bg-gradient-to-b from-[#071338] via-[#0d2a8a] to-[#1f5cff]" />
      <div className="absolute inset-0 bg-[radial-gradient(40rem_22rem_at_20%_20%,rgba(120,160,255,0.35),transparent),radial-gradient(36rem_20rem_at_85%_35%,rgba(160,120,255,0.3),transparent)]" />
      <div className="absolute inset-0 opacity-[0.12] [background-image:linear-gradient(rgba(255,255,255,0.6)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.6)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
      <Gamepad2Icon className="absolute top-24 -left-16 size-72 rotate-[-18deg] text-white/[0.07]" />
      <Gamepad2Icon className="absolute top-10 -right-10 size-80 rotate-[14deg] text-white/[0.07]" />
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-background" />
    </div>
  );
}

function Section({
  id,
  title,
  subtitle,
  action,
  children,
}: {
  id?: string;
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const headingId = `${id ?? title.replace(/\W+/g, "-").toLowerCase()}-title`;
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

function EmptyState({ icon, title, text, children }: { icon: ReactNode; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border bg-white px-6 py-12 text-center shadow-sm">
      <span className="mb-2 flex size-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground [&_svg]:size-6" aria-hidden>
        {icon}
      </span>
      <p className="font-semibold">{title}</p>
      <p className="text-sm text-muted-foreground">{text}</p>
      {children}
    </div>
  );
}
