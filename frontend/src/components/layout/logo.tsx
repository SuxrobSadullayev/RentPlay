import { Gamepad2Icon } from "lucide-react";
import Link from "next/link";
import type { Locale } from "@/i18n/config";
import { localePath } from "@/i18n/paths";
import { cn } from "@/lib/utils";

export function Logo({ locale, className }: { locale: Locale; className?: string }) {
  return (
    <Link
      href={localePath(locale, "/")}
      className={cn("flex items-center gap-2 font-heading text-lg font-extrabold tracking-tight", className)}
      aria-label="RentPlay"
      // Brend nomi brauzerning avto-tarjimasida o'zgarmasin ("Ijaraga olish o'yini" bo'lib qolmasin).
      translate="no"
    >
      <span className="flex size-8 items-center justify-center rounded-xl bg-primary text-white shadow-md shadow-primary/30">
        <Gamepad2Icon className="size-[1.15rem]" aria-hidden />
      </span>
      RentPlay
    </Link>
  );
}
