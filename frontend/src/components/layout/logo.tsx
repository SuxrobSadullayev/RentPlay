import Link from "next/link";
import type { Locale } from "@/i18n/config";
import { localePath } from "@/i18n/paths";

export function Logo({ locale }: { locale: Locale }) {
  return (
    <Link
      href={localePath(locale, "/")}
      className="font-heading text-xl font-extrabold tracking-tight"
      aria-label="RentPlay"
    >
      Rent<span className="text-primary">Play</span>
    </Link>
  );
}
