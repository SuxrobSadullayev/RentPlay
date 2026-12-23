import { ShieldCheckIcon } from "lucide-react";
import Link from "next/link";
import { getDictionary } from "@/i18n/get-dictionary";
import { localePath } from "@/i18n/paths";
import { Logo } from "./logo";
import { mainNavLinks } from "./nav-links";

const FOOTER_MODELS = ["PS5", "PS5_PRO", "PS5_SLIM", "PS4_PRO", "PS4"] as const;

/**
 * Footer (TZ 4.8): qora fon, ustunlar. "Biz haqimizda", aloqa va ijtimoiy tarmoqlar egasi ma'lumot
 * (telefon, Telegram, Instagram) berganda qo'shiladi — mavjud bo'lmagan sahifa yoki havolani qo'ymaymiz.
 */
export async function Footer() {
  const { locale, dict } = await getDictionary();

  const columns = [
    { title: dict.footer.platform, links: mainNavLinks(dict) },
    {
      title: dict.footer.consoles,
      links: FOOTER_MODELS.map((m) => ({ href: `/catalog?console_model=${m}`, label: dict.consoleModels[m] })),
    },
    {
      title: dict.footer.help,
      links: [
        { href: "/faq", label: dict.footer.faq },
        { href: "/terms", label: dict.footer.terms },
        { href: "/privacy", label: dict.footer.privacy },
      ],
    },
  ];

  return (
    <footer className="mt-auto bg-footer text-white">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="space-y-4">
          <Logo locale={locale} />
          <p className="max-w-xs text-sm text-white/60">{dict.footer.tagline}</p>
          <p className="inline-flex items-center gap-2 rounded-full border border-white/15 px-3 py-1.5 text-xs text-white/80">
            <ShieldCheckIcon className="size-4 text-primary" aria-hidden />
            {dict.footer.securePayment}
          </p>
        </div>
        {columns.map((col) => (
          <nav key={col.title} aria-label={col.title} className="space-y-3">
            <h2 className="text-sm font-semibold">{col.title}</h2>
            <ul className="space-y-2.5 text-sm">
              {col.links.map((link) => (
                <li key={link.href}>
                  <Link href={localePath(locale, link.href)} className="text-white/60 transition hover:text-white">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-white/10">
        <div className="mx-auto flex max-w-7xl flex-col gap-1.5 px-4 py-5 text-xs text-white/50 sm:flex-row sm:justify-between sm:gap-6 sm:px-6">
          <p>
            © {dict.meta.siteName}. {dict.footer.rights} {dict.footer.trademark}
          </p>
          <p className="shrink-0">{dict.footer.photoCredit}</p>
        </div>
      </div>
    </footer>
  );
}
