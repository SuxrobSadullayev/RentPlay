"use client";

import { XIcon } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/dictionary-provider";
import { formatMessage } from "@/i18n/format-message";
import { cleanItems, LIMITS } from "@/lib/host-listings";

/** O'yinlar / jihozlar ro'yxati: yozib Enter (yoki "Qo'shish") — teg bo'lib qo'shiladi, × — olib tashlanadi. */
export function TagInput({
  id,
  values,
  onChange,
  invalid,
  describedBy,
}: {
  id: string;
  values: string[];
  onChange: (values: string[]) => void;
  invalid?: boolean;
  describedBy?: string;
}) {
  const { dict } = useI18n();
  const t = dict.hostListing.fields;
  const [text, setText] = useState("");

  const add = () => {
    if (!text.trim()) return;
    onChange(cleanItems([...values, text]));
    setText("");
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      add();
    }
  };

  return (
    <div className="grid gap-2">
      <div className="flex gap-2">
        <Input
          id={id}
          value={text}
          maxLength={LIMITS.itemMax}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
        />
        <Button type="button" variant="secondary" onClick={add}>
          {t.add}
        </Button>
      </div>
      {values.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {values.map((v) => (
            <li key={v} className="inline-flex items-center gap-1 rounded-full bg-primary/10 py-1 pr-1 pl-3 text-sm text-primary">
              {v}
              <button
                type="button"
                onClick={() => onChange(values.filter((x) => x !== v))}
                className="rounded-full p-0.5 hover:bg-primary/15"
                aria-label={formatMessage(t.remove, { item: v })}
              >
                <XIcon className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
