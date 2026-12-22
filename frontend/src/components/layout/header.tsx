import Link from "next/link";
import { Suspense } from "react";
import { getDictionary } from "@/i18n/get-dictionary";
import { localePath } from "@/i18n/paths";
import { HeaderAuth, HeaderAuthFallback } from "./header-auth";
import { HeaderShell } from "./header-shell";
import { LocaleSwitcher } from "./locale-switcher";
import { Logo } from "./logo";
import { mainNavLinks } from "./nav-links";

/**
 * Sayt sarlavhasi (TZ 4.1). Server Component: matnlar serverda tayyorlanadi,
 * brauzerga faqat interaktiv qismlar (shaffoflik, til tanlagich, profil va mobil menyu) uchun JS yuboriladi.
 */
export async function Header() {
  const { locale, dict } = await getDictionary();

  return (
    <HeaderShell>
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6">
        <Logo locale={locale} />

        <nav aria-label={dict.nav.mainNavigation} className="mx-auto hidden items-center gap-1 md:flex">
          {mainNavLinks(dict).map((link) => (
            <Link
              key={link.href}
              href={localePath(locale, link.href)}
              className="rounded-full px-3.5 py-2 text-sm font-medium opacity-90 transition hover:bg-black/5 hover:opacity-100 group-data-[overlay=true]/header:hover:bg-white/15"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2 md:ml-0">
          {/* useSearchParams so'rov vaqtidagi ma'lumot — Suspense ichida bo'lishi shart. */}
          <Suspense fallback={<span className="w-16" />}>
            <LocaleSwitcher />
          </Suspense>
          <Suspense fallback={<HeaderAuthFallback />}>
            <HeaderAuth />
          </Suspense>
        </div>
      </div>
    </HeaderShell>
  );
}
