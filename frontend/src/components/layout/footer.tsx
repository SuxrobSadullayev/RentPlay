import Link from "next/link";
import { getDictionary } from "@/i18n/get-dictionary";
import { localePath } from "@/i18n/paths";
import { Logo } from "./logo";
import { mainNavLinks } from "./nav-links";

/**
 * Footer (TZ 4.8). "Biz haqimizda", FAQ, shartlar va maxfiylik siyosati sahifalari
 * F2 bosqichida yaratiladi va o'shanda havolalari shu yerga qo'shiladi — mavjud
 * bo'lmagan sahifaga havola qo'ymaymiz.
 */
export async function Footer() {
  const { locale, dict } = await getDictionary();

  return (
    <footer className="mt-auto border-t bg-card">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-start md:justify-between">
        <div className="max-w-sm space-y-2">
          <Logo locale={locale} />
          <p className="text-sm text-muted-foreground">{dict.footer.tagline}</p>
        </div>
        <nav aria-label={dict.nav.mainNavigation} className="flex flex-col gap-2 text-sm">
          {mainNavLinks(dict).map((link) => (
            <Link
              key={link.href}
              href={localePath(locale, link.href)}
              className="text-muted-foreground hover:text-foreground"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
      <div className="border-t">
        <p className="mx-auto max-w-7xl px-4 py-4 text-xs text-muted-foreground sm:px-6">
          © {dict.meta.siteName}. {dict.footer.rights}
        </p>
      </div>
    </footer>
  );
}
