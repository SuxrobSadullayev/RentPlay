import Link from "next/link";
import { Suspense } from "react";
import { buttonVariants } from "@/components/ui/button";
import { getDictionary } from "@/i18n/get-dictionary";
import { localePath } from "@/i18n/paths";
import { cn } from "@/lib/utils";
import { LocaleSwitcher } from "./locale-switcher";
import { Logo } from "./logo";
import { MobileNav } from "./mobile-nav";
import { mainNavLinks } from "./nav-links";

/**
 * Sayt sarlavhasi (TZ 4.1). Server Component: matnlar serverda tayyorlanadi,
 * brauzerga faqat interaktiv qismlar (til tanlagich, mobil menyu) uchun JS yuboriladi.
 * Kirish/Profil menyusi F1 (auth) bosqichida shu yerga qo'shiladi.
 */
export async function Header() {
  const { locale, dict } = await getDictionary();

  return (
    <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur supports-backdrop-filter:bg-background/60">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6">
        <Logo locale={locale} />

        <nav aria-label={dict.nav.mainNavigation} className="hidden items-center gap-1 md:flex">
          {mainNavLinks(dict).map((link) => (
            <Link
              key={link.href}
              href={localePath(locale, link.href)}
              className="rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          {/* useSearchParams so'rov vaqtidagi ma'lumot — Suspense ichida bo'lishi shart. */}
          <Suspense fallback={<span className="w-14" />}>
            <LocaleSwitcher />
          </Suspense>
          <div className="hidden items-center gap-2 md:flex">
            <Link
              href={localePath(locale, "/login")}
              className={cn(buttonVariants({ variant: "ghost" }))}
            >
              {dict.nav.login}
            </Link>
            <Link href={localePath(locale, "/register")} className={cn(buttonVariants())}>
              {dict.nav.register}
            </Link>
          </div>
          <div className="md:hidden">
            <MobileNav />
          </div>
        </div>
      </div>
    </header>
  );
}
