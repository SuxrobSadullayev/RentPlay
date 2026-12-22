"use client";

import { SlidersHorizontalIcon, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { backendUrl, request } from "@/lib/api/browser";
import {
  activeFilterCount,
  catalogSearch,
  completeRange,
  CONDITIONS,
  CONSOLE_MODELS,
  type CatalogFilters,
  type Condition,
  type ConsoleModel,
} from "@/lib/catalog-params";
import { todayInTashkent } from "@/lib/dates";
import { cn } from "@/lib/utils";

type Option = { id: string; name: string };
type DistrictOut = { id: string; name_uz: string; name_ru: string };

/**
 * Katalog filtrlari (TZ 5.1). Kompyuterda chap ustunda, telefonda pastdan chiqadigan panelda.
 * Filtrlar "Natijalarni ko'rsatish" bosilganda URL'ga yoziladi — sahifa serverda qayta hisoblanadi.
 */
export function CatalogFilterPanel({ filters, cities }: { filters: CatalogFilters; cities: Option[] }) {
  const { dict } = useI18n();
  const [open, setOpen] = useState(false);
  const count = activeFilterCount(filters);

  return (
    <>
      <aside className="hidden lg:block">
        <div className="sticky top-20 rounded-2xl border bg-white p-5 shadow-sm">
          <FilterForm filters={filters} cities={cities} />
        </div>
      </aside>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger render={<Button variant="outline" className="bg-white lg:hidden" />}>
          <SlidersHorizontalIcon />
          {dict.catalog.filters}
          {count > 0 && <span className="rounded-full bg-primary px-1.5 text-xs text-white">{count}</span>}
        </SheetTrigger>
        <SheetContent side="left" className="w-full max-w-sm overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{dict.catalog.filters}</SheetTitle>
          </SheetHeader>
          <div className="px-4 pb-6">
            <FilterForm filters={filters} cities={cities} onDone={() => setOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

function FilterForm({ filters, cities, onDone }: { filters: CatalogFilters; cities: Option[]; onDone?: () => void }) {
  const { locale, dict } = useI18n();
  const t = dict.catalog;
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState(filters);
  const [districts, setDistricts] = useState<Option[]>([]);
  const today = todayInTashkent();

  // Shahar o'zgarsa — shu shahar tumanlarini yuklaymiz (ochiq ma'lumot, BFF orqali).
  useEffect(() => {
    if (!draft.city_id) return;
    let cancelled = false;
    request<DistrictOut[]>(backendUrl(`/locations/districts?city_id=${encodeURIComponent(draft.city_id)}`))
      .then((list) => {
        if (!cancelled) setDistricts(list.map((d) => ({ id: d.id, name: locale === "ru" ? d.name_ru : d.name_uz })));
      })
      .catch(() => {
        if (!cancelled) setDistricts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [draft.city_id, locale]);

  const set = <K extends keyof CatalogFilters>(key: K, value: CatalogFilters[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  const toggle = <T extends string>(list: T[], value: T) =>
    list.includes(value) ? list.filter((x) => x !== value) : [...list, value];

  const go = (next: Partial<CatalogFilters>) => {
    startTransition(() => {
      router.push(localePath(locale, `/catalog${catalogSearch(next)}`), { scroll: false });
    });
    onDone?.();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { start, end } = completeRange(draft.start_date ?? "", draft.end_date ?? "");
    // Yangi filtr — birinchi sahifadan boshlanadi; saralash saqlanadi.
    go({ ...draft, start_date: start, end_date: end, page: 1 });
  };

  return (
    <form onSubmit={submit} className={cn("grid gap-5", pending && "opacity-60")}>
      <Group label={t.city} htmlFor="f-city">
        <select
          id="f-city"
          className={fieldClass}
          value={draft.city_id ?? ""}
          onChange={(e) => {
            setDistricts([]);
            setDraft((d) => ({ ...d, city_id: e.target.value || undefined, district_id: undefined }));
          }}
        >
          <option value="">{t.allCities}</option>
          {cities.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Group>

      {draft.city_id && districts.length > 0 && (
        <Group label={t.district} htmlFor="f-district">
          <select
            id="f-district"
            className={fieldClass}
            value={draft.district_id ?? ""}
            onChange={(e) => set("district_id", e.target.value || undefined)}
          >
            <option value="">{t.allDistricts}</option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </Group>
      )}

      <Group label={t.dates}>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="date"
            aria-label={t.dateFrom}
            min={today}
            value={draft.start_date ?? ""}
            onChange={(e) => set("start_date", e.target.value || undefined)}
            className={fieldClass}
          />
          <input
            type="date"
            aria-label={t.dateTo}
            min={draft.start_date ?? today}
            value={draft.end_date ?? ""}
            onChange={(e) => set("end_date", e.target.value || undefined)}
            className={fieldClass}
          />
        </div>
      </Group>

      <Group label={t.model}>
        <div className="flex flex-wrap gap-2">
          {CONSOLE_MODELS.map((m) => (
            <Chip
              key={m}
              active={draft.console_model.includes(m)}
              onClick={() => set("console_model", toggle<ConsoleModel>(draft.console_model, m))}
            >
              {dict.consoleModels[m].replace("PlayStation ", "PS")}
            </Chip>
          ))}
        </div>
      </Group>

      <Group label={t.price}>
        <div className="grid grid-cols-2 gap-2">
          <NumberInput label={t.priceFrom} value={draft.min_price} onChange={(v) => set("min_price", v)} />
          <NumberInput label={t.priceTo} value={draft.max_price} onChange={(v) => set("max_price", v)} />
        </div>
      </Group>

      <Group label={t.maxDeposit}>
        <NumberInput label={t.maxDeposit} value={draft.max_deposit} onChange={(v) => set("max_deposit", v)} />
      </Group>

      <Group label={t.receive}>
        <div className="grid gap-2 text-sm">
          <Check label={t.delivery} checked={draft.delivery} onChange={(v) => set("delivery", v)} />
          <Check label={t.pickup} checked={draft.pickup} onChange={(v) => set("pickup", v)} />
        </div>
      </Group>

      <Group label={t.condition}>
        <div className="flex flex-wrap gap-2">
          {CONDITIONS.map((c) => (
            <Chip
              key={c}
              active={draft.condition.includes(c)}
              onClick={() => set("condition", toggle<Condition>(draft.condition, c))}
            >
              {dict.conditions[c]}
            </Chip>
          ))}
        </div>
      </Group>

      <Group label={t.rating} htmlFor="f-rating">
        <select
          id="f-rating"
          className={fieldClass}
          value={draft.min_rating ?? ""}
          onChange={(e) => set("min_rating", e.target.value ? Number(e.target.value) : undefined)}
        >
          <option value="">{t.anyRating}</option>
          {[4, 3].map((r) => (
            <option key={r} value={r}>
              {t.ratingFrom.replace("{value}", String(r))}
            </option>
          ))}
        </select>
      </Group>

      <div className="grid gap-2">
        <Button type="submit" size="lg" disabled={pending}>
          {t.showResults}
        </Button>
        {activeFilterCount(filters) > 0 && (
          <Button type="button" variant="ghost" onClick={() => go({ sort: filters.sort })}>
            <XIcon />
            {t.clearFilters}
          </Button>
        )}
      </div>
    </form>
  );
}

const fieldClass =
  "h-10 w-full rounded-xl border border-input bg-white px-3 text-sm outline-none transition focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30";

function Group({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <fieldset className="grid gap-2">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="text-sm font-semibold">
          {label}
        </label>
      ) : (
        <legend className="mb-2 text-sm font-semibold">{label}</legend>
      )}
      {children}
    </fieldset>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1.5 text-xs font-medium transition",
        active ? "border-primary bg-primary text-white" : "bg-white hover:border-primary/50 hover:text-primary",
      )}
    >
      {children}
    </button>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 rounded accent-[var(--primary)]"
      />
      {label}
    </label>
  );
}

function NumberInput({ label, value, onChange }: { label: string; value?: number; onChange: (v?: number) => void }) {
  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={label}
      placeholder={label}
      value={value === undefined ? "" : value.toLocaleString("ru-RU").replace(/\s/g, " ")}
      onChange={(e) => {
        const digits = e.target.value.replace(/\D/g, "").slice(0, 10);
        onChange(digits ? Number(digits) : undefined);
      }}
      className={fieldClass}
    />
  );
}
