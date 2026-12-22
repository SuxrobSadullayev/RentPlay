import Link from "next/link";
import type { Locale } from "@/i18n/config";
import { localePath } from "@/i18n/paths";

export function Logo({ locale }: { locale: Locale }) {
  return (
    <Link
      href={localePath(locale, "/")}
      className="font-heading text-xl font-extrabold tracking-tight"
      aria-label="RentPlay"
      // Brend nomi brauzerning avto-tarjimasida o'zgarmasin ("Ijaraga olish o'yini" bo'lib qolmasin).
      translate="no"
    >
      Rent<span className="text-primary">Play</span>
    </Link>
  );
}
