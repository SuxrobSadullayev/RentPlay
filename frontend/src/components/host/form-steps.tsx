"use client";

import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Field, fieldAria } from "@/components/auth/field";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { backendUrl, request } from "@/lib/api/browser";
import type { District } from "@/lib/api/public";
import { formatUZS, sumToTiyin } from "@/lib/format";
import {
  CONDITIONS,
  CONSOLE_MODELS,
  LIMITS,
  parseWhole,
  type Errors,
  type FormStep,
  type ListingForm,
} from "@/lib/host-listings";
import { cn } from "@/lib/utils";
import { TagInput } from "./tag-input";

export type CityOption = { id: string; name: string };
type Setter = <K extends keyof ListingForm>(key: K, value: ListingForm[K]) => void;

export const selectClass =
  "h-11 w-full rounded-xl border border-input bg-white px-3 text-sm outline-none transition focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20";
export const textareaClass =
  "min-h-32 w-full rounded-xl border border-input bg-white px-3 py-2.5 text-sm outline-none transition focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20";

/** 1–4-qadamlar maydonlari. Holat (forma) yuqorida — ListingWizard'da: qadamlar orasida yo'qolmaydi. */
export function FormStepFields(props: { step: FormStep; form: ListingForm; set: Setter; errors: Errors; cities: CityOption[] }) {
  switch (props.step) {
    case "console":
      return <ConsoleFields {...props} />;
    case "kit":
      return <KitFields {...props} />;
    case "pricing":
      return <PricingFields {...props} />;
    case "location":
      return <LocationFields {...props} />;
  }
}

type Props = { form: ListingForm; set: Setter; errors: Errors };

function useFieldError() {
  const { dict } = useI18n();
  return (errors: Errors, key: keyof ListingForm) => {
    const code = errors[key];
    return code ? dict.hostListing.errors[code] : undefined;
  };
}

function ConsoleFields({ form, set, errors }: Props) {
  const { dict } = useI18n();
  const t = dict.hostListing.fields;
  const err = useFieldError();
  return (
    <div className="grid gap-5">
      <Field id="l-title" label={t.title} error={err(errors, "title")} hint={t.titleHint}>
        <Input
          {...fieldAria("l-title", err(errors, "title"), t.titleHint)}
          value={form.title}
          maxLength={LIMITS.titleMax}
          onChange={(e) => set("title", e.target.value)}
        />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="l-model" label={t.model} error={err(errors, "console_model")}>
          <select
            {...fieldAria("l-model", err(errors, "console_model"))}
            className={selectClass}
            value={form.console_model}
            onChange={(e) => set("console_model", e.target.value as ListingForm["console_model"])}
          >
            <option value="">{t.choose}</option>
            {CONSOLE_MODELS.map((m) => (
              <option key={m} value={m}>
                {dict.consoleModels[m]}
              </option>
            ))}
          </select>
        </Field>
        <Field id="l-condition" label={t.condition} error={err(errors, "condition")}>
          <select
            {...fieldAria("l-condition", err(errors, "condition"))}
            className={selectClass}
            value={form.condition}
            onChange={(e) => set("condition", e.target.value as ListingForm["condition"])}
          >
            <option value="">{t.choose}</option>
            {CONDITIONS.map((c) => (
              <option key={c} value={c}>
                {dict.conditions[c]}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field id="l-year" label={t.year} error={err(errors, "manufacture_year")} hint={t.optional}>
        <Input
          {...fieldAria("l-year", err(errors, "manufacture_year"), t.optional)}
          className="sm:max-w-40"
          inputMode="numeric"
          value={form.manufacture_year}
          maxLength={4}
          onChange={(e) => set("manufacture_year", e.target.value)}
        />
      </Field>
      <Field id="l-description" label={t.description} error={err(errors, "description")} hint={t.descriptionHint}>
        <textarea
          {...fieldAria("l-description", err(errors, "description"), t.descriptionHint)}
          className={textareaClass}
          rows={6}
          value={form.description}
          maxLength={LIMITS.descriptionMax}
          onChange={(e) => set("description", e.target.value)}
        />
      </Field>
    </div>
  );
}

export function CheckRow({ id, checked, onChange, children, invalid }: { id: string; checked: boolean; onChange: (v: boolean) => void; children: ReactNode; invalid?: boolean }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-center gap-3 rounded-xl border bg-white px-4 py-3 text-sm has-data-checked:border-primary/40 has-data-checked:bg-primary/5">
      {/* Base UI `id`ni yashirin <input>ga beradi — ko'rinadigan role="checkbox" nomini label'dan olmaydi, shuning uchun aria-labelledby. */}
      <Checkbox
        id={id}
        aria-labelledby={`${id}-text`}
        checked={checked}
        onCheckedChange={(v) => onChange(v === true)}
        aria-invalid={invalid || undefined}
      />
      <span id={`${id}-text`}>{children}</span>
    </label>
  );
}

function KitFields({ form, set, errors }: Props) {
  const { dict } = useI18n();
  const t = dict.hostListing.fields;
  const err = useFieldError();
  return (
    <div className="grid gap-5">
      <Field id="l-controllers" label={t.controllers} error={err(errors, "controllers_count")}>
        <Input
          {...fieldAria("l-controllers", err(errors, "controllers_count"))}
          className="sm:max-w-32"
          type="number"
          min={0}
          max={LIMITS.controllersMax}
          value={form.controllers_count}
          onChange={(e) => set("controllers_count", e.target.value)}
        />
      </Field>
      <fieldset className="grid gap-2">
        <legend className="mb-1.5 text-sm font-medium">{t.kit}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          <CheckRow id="l-hdmi" checked={form.has_hdmi_cable} onChange={(v) => set("has_hdmi_cable", v)}>{t.hdmi}</CheckRow>
          <CheckRow id="l-power" checked={form.has_power_cable} onChange={(v) => set("has_power_cable", v)}>{t.power}</CheckRow>
          <CheckRow id="l-charging" checked={form.has_charging_cable} onChange={(v) => set("has_charging_cable", v)}>{t.charging}</CheckRow>
        </div>
      </fieldset>
      <Field id="l-games" label={t.games} error={err(errors, "games")} hint={t.gamesHint}>
        <TagInput
          id="l-games"
          values={form.games}
          onChange={(v) => set("games", v)}
          invalid={Boolean(errors.games)}
          describedBy={errors.games ? "l-games-error" : "l-games-hint"}
        />
      </Field>
      <Field id="l-accessories" label={t.accessories} error={err(errors, "accessories")} hint={t.accessoriesHint}>
        <TagInput
          id="l-accessories"
          values={form.accessories}
          onChange={(v) => set("accessories", v)}
          invalid={Boolean(errors.accessories)}
          describedBy={errors.accessories ? "l-accessories-error" : "l-accessories-hint"}
        />
      </Field>
    </div>
  );
}

function PricingFields({ form, set, errors }: Props) {
  const { locale, dict } = useI18n();
  const t = dict.hostListing.fields;
  const err = useFieldError();
  const daily = parseWhole(form.daily_price, LIMITS.dailyMin, LIMITS.dailyMax);
  // Backend: komissiya = 10%, butun so'mgacha pastga yaxlitlanadi; host'ga qolgan qismi.
  const payout = daily === null ? null : daily - Math.floor(daily / 10);
  const dailyHint = payout === null ? undefined : formatMessage(t.payoutHint, { amount: formatUZS(sumToTiyin(payout), locale) });
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field id="l-daily" label={t.dailyPrice} error={err(errors, "daily_price")} hint={dailyHint}>
        <Input
          {...fieldAria("l-daily", err(errors, "daily_price"), dailyHint)}
          inputMode="numeric"
          value={form.daily_price}
          onChange={(e) => set("daily_price", e.target.value)}
        />
      </Field>
      <Field id="l-deposit" label={t.deposit} error={err(errors, "deposit_amount")} hint={t.depositHint}>
        <Input
          {...fieldAria("l-deposit", err(errors, "deposit_amount"), t.depositHint)}
          inputMode="numeric"
          value={form.deposit_amount}
          onChange={(e) => set("deposit_amount", e.target.value)}
        />
      </Field>
      <Field id="l-min" label={t.minDays} error={err(errors, "min_rental_days")}>
        <Input
          {...fieldAria("l-min", err(errors, "min_rental_days"))}
          type="number"
          min={1}
          max={LIMITS.minDaysMax}
          value={form.min_rental_days}
          onChange={(e) => set("min_rental_days", e.target.value)}
        />
      </Field>
      <Field id="l-max" label={t.maxDays} error={err(errors, "max_rental_days")} hint={t.maxDaysHint}>
        <Input
          {...fieldAria("l-max", err(errors, "max_rental_days"), t.maxDaysHint)}
          type="number"
          min={1}
          max={LIMITS.maxDaysMax}
          value={form.max_rental_days}
          onChange={(e) => set("max_rental_days", e.target.value)}
        />
      </Field>
    </div>
  );
}

function LocationFields({ form, set, errors, cities }: Props & { cities: CityOption[] }) {
  const { locale, dict } = useI18n();
  const t = dict.hostListing.fields;
  const err = useFieldError();
  const districts = useQuery({
    queryKey: ["districts", form.city_id],
    queryFn: () => request<District[]>(backendUrl(`/locations/districts?city_id=${encodeURIComponent(form.city_id)}`)),
    enabled: Boolean(form.city_id),
    staleTime: 60 * 60 * 1000,
  });
  const methodsError = err(errors, "pickup_available");

  return (
    <div className="grid gap-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="l-city" label={t.city} error={err(errors, "city_id")}>
          <select
            {...fieldAria("l-city", err(errors, "city_id"))}
            className={selectClass}
            value={form.city_id}
            onChange={(e) => {
              set("city_id", e.target.value);
              set("district_id", "");
            }}
          >
            <option value="">{t.choose}</option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field id="l-district" label={t.district}>
          <select
            id="l-district"
            className={selectClass}
            value={form.district_id}
            disabled={!form.city_id || !districts.data?.length}
            onChange={(e) => set("district_id", e.target.value)}
          >
            <option value="">{t.districtAny}</option>
            {districts.data?.map((d) => (
              <option key={d.id} value={d.id}>
                {locale === "ru" ? d.name_ru : d.name_uz}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <fieldset className="grid gap-3" aria-describedby={methodsError ? "l-methods-error" : undefined}>
        <legend className="mb-1.5 text-sm font-medium">{t.methods}</legend>
        <CheckRow id="l-pickup" checked={form.pickup_available} onChange={(v) => set("pickup_available", v)} invalid={Boolean(methodsError)}>
          {t.pickup}
        </CheckRow>
        {form.pickup_available && (
          <div className="pl-1 sm:pl-8">
            <Field id="l-address" label={t.pickupAddress} error={err(errors, "pickup_address")} hint={t.pickupAddressHint}>
              <Input
                {...fieldAria("l-address", err(errors, "pickup_address"), t.pickupAddressHint)}
                value={form.pickup_address}
                maxLength={LIMITS.addressMax}
                onChange={(e) => set("pickup_address", e.target.value)}
              />
            </Field>
          </div>
        )}
        <CheckRow id="l-delivery" checked={form.delivery_available} onChange={(v) => set("delivery_available", v)} invalid={Boolean(methodsError)}>
          {t.delivery}
        </CheckRow>
        {form.delivery_available && (
          <div className="pl-1 sm:pl-8">
            <Field id="l-delivery-price" label={t.deliveryPrice} error={err(errors, "delivery_price")} hint={t.deliveryPriceHint}>
              <Input
                {...fieldAria("l-delivery-price", err(errors, "delivery_price"), t.deliveryPriceHint)}
                className={cn("sm:max-w-56")}
                inputMode="numeric"
                value={form.delivery_price}
                onChange={(e) => set("delivery_price", e.target.value)}
              />
            </Field>
          </div>
        )}
        {methodsError && (
          <p id="l-methods-error" role="alert" className="text-xs text-destructive">
            {methodsError}
          </p>
        )}
      </fieldset>
    </div>
  );
}
