import { CalendarCheckIcon, Gamepad2Icon, SearchIcon } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { getDictionary } from "@/i18n/get-dictionary";
import { localePath } from "@/i18n/paths";
import { cn } from "@/lib/utils";

/** TZ 4.3: bosh sahifadagi kategoriyalar. Bosilganda katalog shu model bilan ochiladi. */
const CATEGORY_MODELS = ["PS5", "PS5_SLIM", "PS5_PRO", "PS4", "PS4_SLIM", "PS4_PRO"] as const;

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
      {/* Hero (TZ 4.2). Qidiruv formasi katalog tayyor bo'lgach (F2) shu yerga qo'shiladi. */}
      <section className="relative overflow-hidden border-b">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_50%_at_50%_0%,color-mix(in_oklab,var(--primary)_35%,transparent),transparent)]"
        />
        <div className="relative mx-auto flex max-w-4xl flex-col items-center gap-6 px-4 py-20 text-center sm:py-28">
          <h1 className="text-4xl font-extrabold sm:text-6xl">{t.heroTitle}</h1>
          <p className="max-w-2xl text-lg text-muted-foreground">{t.heroSubtitle}</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link
              href={localePath(locale, "/catalog")}
              className={cn(buttonVariants({ size: "lg" }), "h-11 px-6 text-base")}
            >
              {t.findConsole}
            </Link>
            <Link
              href={localePath(locale, "/host")}
              className={cn(buttonVariants({ variant: "outline", size: "lg" }), "h-11 px-6 text-base")}
            >
              {t.startHosting}
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6" aria-labelledby="categories">
        <h2 id="categories" className="mb-6 text-2xl font-bold">
          {t.categoriesTitle}
        </h2>
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
          {CATEGORY_MODELS.map((model) => (
            <li key={model}>
              <Link
                href={localePath(locale, `/catalog?console_model=${model}`)}
                className="flex h-24 items-center justify-center rounded-xl border bg-card px-3 text-center font-heading font-semibold transition-colors hover:border-primary hover:text-brand-soft"
              >
                {dict.consoleModels[model]}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section id="how-it-works" className="scroll-mt-20 border-y bg-card/50" aria-labelledby="how-title">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
          <h2 id="how-title" className="mb-8 text-2xl font-bold">
            {t.howItWorksTitle}
          </h2>
          <ol className="grid gap-6 md:grid-cols-3">
            {steps.map(({ icon: Icon, title, text }, index) => (
              <li key={title} className="rounded-xl border bg-card p-6">
                <div className="mb-4 flex items-center gap-3">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-primary/15 text-brand-soft">
                    <Icon aria-hidden className="size-5" />
                  </span>
                  <span className="text-sm text-muted-foreground">{index + 1}</span>
                </div>
                <h3 className="mb-1 text-lg font-semibold">{title}</h3>
                <p className="text-sm text-muted-foreground">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6">
        <div className="flex flex-col items-start gap-4 rounded-2xl border bg-gradient-to-br from-primary/25 to-card p-8 sm:p-12">
          <h2 className="text-3xl font-bold">{t.hostTitle}</h2>
          <p className="max-w-xl text-muted-foreground">{t.hostText}</p>
          <Link href={localePath(locale, "/host")} className={cn(buttonVariants({ size: "lg" }), "h-11 px-6")}>
            {t.startHosting}
          </Link>
        </div>
      </section>
    </>
  );
}
