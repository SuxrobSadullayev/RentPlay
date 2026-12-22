"use client";

import { ImagePlusIcon, XIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Bir nechta rasm tanlash: oldindan ko'rish (`blob:` havola) va olib tashlash.
 * Fayllar hali hech qayerga yuborilmaydi — forma "Yuborish"da hammasini bitta multipart so'rovda jo'natadi.
 */
export function PhotoPicker({
  onChange,
  max,
  label,
  addLabel,
  removeLabel,
  hint,
  error,
}: {
  onChange: (files: File[]) => void;
  max: number;
  label: string;
  addLabel: string;
  removeLabel: string;
  hint: string;
  error?: string;
}) {
  const id = useId();
  // Har bir fayl uchun bitta `blob:` havola. U hodisada yaratiladi va olib tashlanganda yoki komponent
  // yopilganda bo'shatiladi — aks holda brauzer xotirasida qolib ketadi.
  const [items, setItems] = useState<{ file: File; url: string }[]>([]);
  const live = useRef<string[]>([]);
  useEffect(() => () => live.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const update = (next: { file: File; url: string }[]) => {
    live.current = next.map((i) => i.url);
    setItems(next);
    onChange(next.map((i) => i.file));
  };

  return (
    <div className="grid gap-2">
      <span className="text-sm font-medium">{label}</span>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {items.map(({ url }, i) => (
          <li key={url} className="relative aspect-square overflow-hidden rounded-xl bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element -- blob: havolani next/image optimallashtira olmaydi */}
            <img src={url} alt="" className="size-full object-cover" />
            <button
              type="button"
              onClick={() => {
                URL.revokeObjectURL(url);
                update(items.filter((_, j) => j !== i));
              }}
              className="absolute top-1 right-1 rounded-full bg-black/60 p-1 text-white hover:bg-black/80"
              aria-label={`${removeLabel} ${i + 1}`}
            >
              <XIcon className="size-3.5" />
            </button>
          </li>
        ))}
        {items.length < max && (
          <li>
            <label
              htmlFor={id}
              className={cn(
                "flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed text-xs text-muted-foreground hover:border-primary hover:text-primary",
                error && "border-destructive",
              )}
            >
              <ImagePlusIcon className="size-5" aria-hidden />
              {addLabel}
            </label>
            <input
              id={id}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="sr-only"
              aria-invalid={error ? true : undefined}
              aria-describedby={`${id}-msg`}
              onChange={(e) => {
                const picked = Array.from(e.target.files ?? []).slice(0, max - items.length);
                e.target.value = ""; // o'sha faylni qayta tanlash ham ishlasin
                update([...items, ...picked.map((file) => ({ file, url: URL.createObjectURL(file) }))]);
              }}
            />
          </li>
        )}
      </ul>
      <p id={`${id}-msg`} role={error ? "alert" : undefined} className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")}>
        {error ?? hint}
      </p>
    </div>
  );
}
