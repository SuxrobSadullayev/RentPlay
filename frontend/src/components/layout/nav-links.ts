import type { Dictionary } from "@/i18n/dictionaries/uz";

/** Header, mobil menyu va footer'dagi asosiy havolalar — bir joyda, takrorlanmasin. */
export function mainNavLinks(dict: Dictionary) {
  return [
    { href: "/catalog", label: dict.nav.catalog },
    { href: "/#how-it-works", label: dict.nav.howItWorks },
    { href: "/host", label: dict.nav.becomeHost },
  ];
}
