"use client";

import { CheckIcon, GlobeIcon } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { localeLabels, locales } from "@/i18n/config";
import { useI18n } from "@/i18n/dictionary-provider";
import { switchLocalePath } from "@/i18n/paths";

/** Til tanlash (TZ 4.1). Joriy sahifa va filtrlar saqlanadi, faqat til qismi almashadi. */
export function LocaleSwitcher() {
  const { locale, dict } = useI18n();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  function change(target: (typeof locales)[number]) {
    const query = searchParams.toString();
    router.push(`${switchLocalePath(pathname, target)}${query ? `?${query}` : ""}`);
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            aria-label={dict.nav.language}
            className="h-8 gap-1 rounded-full border-border bg-white/70 px-3 group-data-[overlay=true]/header:border-white/30 group-data-[overlay=true]/header:bg-white/15 group-data-[overlay=true]/header:text-white"
          />
        }
      >
        <GlobeIcon />
        <span className="text-xs font-semibold uppercase">{locale}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {locales.map((l) => (
          <DropdownMenuItem key={l} onClick={() => change(l)} lang={l}>
            {localeLabels[l]}
            {l === locale && <CheckIcon className="ml-auto" aria-hidden />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
