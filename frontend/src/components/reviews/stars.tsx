"use client";

import { StarIcon } from "lucide-react";
import { useId, useState } from "react";
import { cn } from "@/lib/utils";

const SCALE = [1, 2, 3, 4, 5] as const;

/** Faqat ko'rsatish: 1–5 yulduz (o'rtacha reyting eng yaqin butun songa yaxlitlanadi). */
export function Stars({ value, label, className, size = "sm" }: { value: number; label: string; className?: string; size?: "sm" | "lg" }) {
  const filled = Math.round(value);
  return (
    <span role="img" aria-label={label} className={cn("inline-flex gap-0.5", className)}>
      {SCALE.map((i) => (
        <StarIcon
          key={i}
          aria-hidden
          className={cn(size === "lg" ? "size-5" : "size-4", i <= filled ? "fill-amber-400 text-amber-400" : "text-slate-200")}
        />
      ))}
    </span>
  );
}

/**
 * Baho tanlash. Ichida oddiy radio tugmalar: klaviatura (← →), ekran o'quvchi va forma
 * hammasi brauzerning o'zida ishlaydi; ustiga faqat yulduz ko'rinishi beriladi.
 */
export function StarInput({
  value,
  onChange,
  legend,
  labels,
  invalid,
}: {
  value: number | null;
  onChange: (value: number) => void;
  legend: string;
  /** Har bir baho uchun izoh: 1 — "Juda yomon" … 5 — "A'lo". */
  labels: readonly [string, string, string, string, string];
  invalid?: boolean;
}) {
  const name = useId();
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? value ?? 0;

  return (
    <fieldset aria-invalid={invalid || undefined}>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="flex items-center gap-3">
        <div className="flex" onMouseLeave={() => setHover(null)}>
          {SCALE.map((i) => (
            <label
              key={i}
              onMouseEnter={() => setHover(i)}
              className="cursor-pointer rounded-lg p-1 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50"
            >
              <input
                type="radio"
                name={name}
                value={i}
                checked={value === i}
                onChange={() => onChange(i)}
                className="sr-only"
                aria-label={`${i} — ${labels[i - 1]}`}
              />
              <StarIcon
                aria-hidden
                className={cn(
                  "size-8 transition",
                  i <= shown ? "fill-amber-400 text-amber-400" : invalid ? "text-rose-300" : "text-slate-300",
                )}
              />
            </label>
          ))}
        </div>
        {shown > 0 && <span className="text-sm text-muted-foreground">{labels[shown - 1]}</span>}
      </div>
    </fieldset>
  );
}
