"use client";

import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { formatLocalDigits } from "@/lib/phone";
import { cn } from "@/lib/utils";

/**
 * O'zbekiston raqami: "+998" prefiks qat'iy, foydalanuvchi faqat 9 ta raqam yozadi ("90 123 45 67").
 * Qiymat formadagi holatda guruhlangan ko'rinishda saqlanadi; backend'ga yuborishdan oldin
 * `normalizeUzPhone` uni "+998901234567" ga aylantiradi.
 */
export function PhoneInput({
  value,
  onChange,
  className,
  ...props
}: Omit<ComponentProps<"input">, "value" | "onChange" | "type"> & {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className={cn("flex", className)}>
      <span className="flex items-center rounded-l-xl border border-r-0 border-input bg-muted px-3.5 text-sm text-muted-foreground select-none">
        +998
      </span>
      <Input
        {...props}
        type="tel"
        inputMode="numeric"
        autoComplete="tel-national"
        placeholder="90 123 45 67"
        className="rounded-l-none"
        value={value}
        onChange={(e) => {
          // Avtoto'ldirish "+998901234567" qo'ysa, boshidagi 998 ni olib tashlaymiz.
          const digits = e.target.value.replace(/\D/g, "");
          const local = digits.length > 9 && digits.startsWith("998") ? digits.slice(3) : digits;
          onChange(formatLocalDigits(local));
        }}
      />
    </div>
  );
}
