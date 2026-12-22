"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { catalogSearch, SORTS, type CatalogFilters, type Sort } from "@/lib/catalog-params";

/** Saralash (TZ 5.2). "Eng ko'p bron qilingan" backend'da hali yo'q — qo'shilganda shu ro'yxatga tushadi. */
export function SortSelect({ filters }: { filters: CatalogFilters }) {
  const { locale, dict } = useI18n();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <label className="flex items-center gap-2 text-sm">
      <span className="hidden text-muted-foreground sm:inline">{dict.catalog.sort}:</span>
      <select
        value={filters.sort}
        disabled={pending}
        onChange={(e) =>
          startTransition(() =>
            router.push(
              localePath(locale, `/catalog${catalogSearch({ ...filters, sort: e.target.value as Sort, page: 1 })}`),
              { scroll: false },
            ),
          )
        }
        className="h-10 cursor-pointer rounded-full border border-input bg-white px-4 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
      >
        {SORTS.map((s) => (
          <option key={s} value={s}>
            {dict.catalog.sorts[s]}
          </option>
        ))}
      </select>
    </label>
  );
}
