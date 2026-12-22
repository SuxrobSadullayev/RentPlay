"use client";

import { CalendarIcon, Gamepad2Icon, MapPinIcon, SearchIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/dictionary-provider";
import { localePath } from "@/i18n/paths";
import { completeRange } from "@/lib/catalog-params";
import { todayInTashkent } from "@/lib/dates";

type CityOption = { id: string; name: string };

/**
 * Hero qidiruv paneli (TZ 4.2): shahar, konsol modeli, ijara sanalari → katalog.
 * Filtrlar URL query'ga yoziladi (katalog shu parametrlarni backend'ga uzatadi), shuning uchun
 * natija havolasini ulashish yoki "orqaga" tugmasi bilan qaytish mumkin.
 */
export function HeroSearch({ cities, models }: { cities: CityOption[]; models: { value: string; label: string }[] }) {
  const { locale, dict } = useI18n();
  const t = dict.home.search;
  const router = useRouter();
  const [city, setCity] = useState("");
  const [model, setModel] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  return (
    <form
      role="search"
      className="mx-auto grid w-full max-w-4xl gap-1 rounded-3xl bg-white p-2 text-left text-foreground shadow-2xl shadow-slate-900/15 ring-1 ring-black/5 md:grid-cols-[1fr_1fr_1.3fr_auto] md:items-center md:rounded-full"
      onSubmit={(e) => {
        e.preventDefault();
        const params = new URLSearchParams();
        if (city) params.set("city_id", city);
        if (model) params.set("console_model", model);
        // Katalog sanalarni faqat juftlikda qabul qiladi: bitta sana = bir kunlik ijara.
        const { start, end } = completeRange(from, to);
        if (start && end) {
          params.set("start_date", start);
          params.set("end_date", end);
        }
        const query = params.toString();
        router.push(localePath(locale, `/catalog${query ? `?${query}` : ""}`));
      }}
    >
      <Segment icon={<MapPinIcon />} label={t.city} htmlFor="hero-city">
        <select id="hero-city" value={city} onChange={(e) => setCity(e.target.value)} className={selectClass}>
          <option value="">{t.allCities}</option>
          {cities.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Segment>

      <Segment icon={<Gamepad2Icon />} label={t.model} htmlFor="hero-model" divider>
        <select id="hero-model" value={model} onChange={(e) => setModel(e.target.value)} className={selectClass}>
          <option value="">{t.anyModel}</option>
          {models.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </Segment>

      <Segment icon={<CalendarIcon />} label={t.dates} htmlFor="hero-from" divider>
        <div className="flex items-center gap-1.5">
          <input
            id="hero-from"
            type="date"
            min={todayInTashkent()}
            aria-label={t.from}
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              if (to && e.target.value > to) setTo("");
            }}
            className={dateClass}
          />
          <span className="text-muted-foreground">—</span>
          <input
            type="date"
            aria-label={t.to}
            value={to}
            min={from || todayInTashkent()}
            onChange={(e) => setTo(e.target.value)}
            className={dateClass}
          />
        </div>
      </Segment>

      <Button type="submit" size="lg" className="h-12 w-full px-7 md:w-auto">
        <SearchIcon />
        {t.submit}
      </Button>
    </form>
  );
}

const selectClass =
  "w-full cursor-pointer appearance-none truncate bg-transparent text-sm font-semibold outline-none";
const dateClass = "w-full min-w-0 bg-transparent text-sm font-semibold outline-none [color-scheme:light]";

function Segment({
  icon,
  label,
  htmlFor,
  divider,
  children,
}: {
  icon: ReactNode;
  label: string;
  htmlFor: string;
  divider?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={
        "relative flex items-center gap-3 rounded-2xl px-4 py-2.5 transition-colors focus-within:bg-accent hover:bg-muted md:rounded-full " +
        (divider ? "md:before:absolute md:before:top-1/4 md:before:left-0 md:before:h-1/2 md:before:w-px md:before:bg-border" : "")
      }
    >
      <span className="text-primary [&_svg]:size-[1.15rem]" aria-hidden>
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <label htmlFor={htmlFor} className="block text-[0.7rem] font-medium text-muted-foreground">
          {label}
        </label>
        {children}
      </div>
    </div>
  );
}
